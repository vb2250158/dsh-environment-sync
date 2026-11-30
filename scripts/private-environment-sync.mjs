/** Synchronize one DSH environment through a separate private data directory. */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseDocument, stringify } from 'yaml'
import { exportAgentPresets, prepareAgentPresets } from '../lib/agent-preset-sync.js'
import { profilesShareEnvironment } from './sync-third-party-plugins.mjs'
import { readMachineLocalSettings, retainSharedPluginPins, selectLocalPatchRows } from '../lib/local-only-plugins.js'

export const PRIVATE_ENVIRONMENT_SCHEMA_VERSION = 2
export const PRIVATE_SYNC_KEY_FILENAME = 'private-sync.key'
export const PRIVATE_SYNC_LOCAL_SETTINGS_FILENAME = 'private-sync.local.yaml'
const PACKAGE_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)))
const PROFILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
const CREDENTIAL_FILES = ['.credentials.yaml', 'plugins/subscriptions/auth.json']
const MACHINE_DECLARATIONS = { localOnlyPlugins: null, preserveLocalCredentials: null, preserveLocalPluginPins: null, preserveLocalProfileEntries: null }
const MACHINE_SETTINGS = {
  'nas-workspace-support': null,
  'emotional-role-workbench': null,
  'emotional-chat-workbench': null,
  'rabi-default-persona': { managerBaseUrl: null },
}

function pickMachineSettings(settings, mask = MACHINE_SETTINGS) {
  const result = {}
  for (const [key, value] of Object.entries(mask)) {
    if (!Object.hasOwn(settings, key)) continue
    result[key] = value !== null && typeof value === 'object' && !Array.isArray(value)
      ? pickMachineSettings(settings[key] ?? {}, value)
      : settings[key]
  }
  return result
}

function parseMapping(source, description) {
  const document = parseDocument(source)
  if (document.errors.length > 0) throw new Error(`${description} is not valid YAML: ${document.errors[0].message}`)
  const value = document.toJS()
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${description} must contain a top-level YAML mapping`)
  }
  return value
}

/** Normalize settings namespaces renamed by the DSH 0.2 profile migration. */
function normalizeSettings(settings) {
  const result = { ...settings }
  for (const [oldName, newName] of [['llm-provider-visibility', 'provider-visibility'], ['agent-presets', 'agent-preset-registry'], ['ui-onboarding', 'ui-settings-general'], ['jev-context-gate', 'dsh-jev-context-gate']]) {
    if (!Object.hasOwn(result, oldName)) continue
    result[newName] = deepMerge(result[oldName], result[newName] ?? {})
    delete result[oldName]
  }
  // The blue foundation has no selectable-theme configuration in the current runtime.
  delete result['private-theme-blue']
  const preset = result['agent-preset-registry']
  if (preset && Object.hasOwn(preset, 'default')) {
    result['agent-preset-registry'] = { ...preset, selectedDefault: preset.selectedDefault ?? preset.default }
    delete result['agent-preset-registry'].default
  }
  return result
}

function requireProfile(profile) {
  if (typeof profile !== 'string' || !PROFILE_NAME_PATTERN.test(profile)) {
    throw new TypeError('Private environment profile must contain only letters, numbers, underscores, and hyphens')
  }
  return profile
}

function isInside(parent, candidate) {
  const value = relative(parent, candidate)
  return value === '' || (!value.startsWith(`..${sep}`) && value !== '..' && !isAbsolute(value))
}

/** Resolve a private data directory and reject the public plugin source tree. */
export function resolvePrivateDataRoot(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError('Private data directory is required')
  if (!isAbsolute(value)) throw new TypeError('Private data directory must be an absolute path')
  const path = resolve(value)
  if (isInside(PACKAGE_ROOT, path)) throw new Error('Private data directory must be outside the public plugin repository')
  return path
}

/** Return every synchronized file for one profile. */
export function privateEnvironmentPaths(dataRootPath, profile = 'web') {
  const root = resolvePrivateDataRoot(dataRootPath)
  const safeProfile = requireProfile(profile)
  return Object.freeze({
    root,
    manifest: join(root, 'environment.json'),
    settings: join(root, 'settings.yaml'),
    instructions: join(root, 'AGENTS.md'),
    homePatch: join(root, 'cordis.patch.yml'),
    profilePatch: join(root, 'profiles', safeProfile, 'cordis.patch.yml'),
    credentials: join(root, 'credentials.enc.json'),
    thirdParty: join(root, 'config', 'plugins.json'),
  })
}

async function readText(path, required = false) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (!required && error?.code === 'ENOENT') return ''
    throw error
  }
}

async function writeAtomic(path, contents, mode) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.private-sync.tmp`
  await writeFile(temporary, contents, { encoding: 'utf8', ...(mode === undefined ? {} : { mode }) })
  await rename(temporary, path)
}

async function copyOptional(source, target) {
  const contents = await readText(source)
  if (contents === '') return false
  await writeAtomic(target, contents)
  return true
}

function deepMerge(base, overlay) {
  if (overlay === null || typeof overlay !== 'object' || Array.isArray(overlay)) return overlay
  const result = base !== null && typeof base === 'object' && !Array.isArray(base) ? { ...base } : {}
  for (const [key, value] of Object.entries(overlay)) result[key] = deepMerge(result[key], value)
  return result
}

/** Remove machine-owned overlay fields from effective settings before export. */
function sharedSettings(settings, overlay) {
  const result = structuredClone(settings)
  for (const [key, value] of Object.entries(overlay)) {
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && result[key] !== null && typeof result[key] === 'object' && !Array.isArray(result[key])) {
      result[key] = sharedSettings(result[key], value)
      if (Object.keys(result[key]).length === 0) delete result[key]
    } else {
      delete result[key]
    }
  }
  return result
}

/** Retained overlay values cannot reintroduce machine paths, device addresses or credential material. */
function portableOverlayValue(value, name = '', ancestors = new Set()) {
  if (/^(?:api[-_]?key|access[-_]?token|refresh[-_]?token|token|password|secret|client[-_]?secret|private[-_]?key|authorization|cookie|credentials?)$/i.test(name) || /(?:path|directory|dir|root)$/i.test(name)) return false
  if (typeof value === 'string') {
    if (/^(?:[a-z]:[\\/]|[\\/]|~[\\/]|\.\.?[\\/]|file:)/i.test(value)) return false
    const device = host => /^(?:localhost|0\.0\.0\.0|127(?:\.|$)|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd][a-f0-9]{2}:|fe[89ab][a-f0-9]:)/i.test(host.replace(/^\[|\]$/g, ''))
    if (device(value)) return false
    let url
    try { url = new URL(value) } catch { return true }
    return !url.username && !url.password && !device(url.hostname) && !/\.(?:local|lan|internal)$/i.test(url.hostname)
  }
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object' || ancestors.has(value)) return false
  ancestors.add(value)
  const valid = (Array.isArray(value) ? value.map(item => ['', item]) : Object.entries(value)).every(([key, item]) => portableOverlayValue(item, key, ancestors))
  ancestors.delete(value)
  return valid
}

/** Select only explicit overlay leaves already present in the previous shared snapshot. */
function retainedOverlaySettings(previous, overlay) {
  const result = {}
  for (const [key, mask] of Object.entries(overlay)) {
    if (!Object.hasOwn(previous, key)) continue
    const value = previous[key]
    if (mask !== null && typeof mask === 'object' && !Array.isArray(mask)) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) continue
      const nested = retainedOverlaySettings(value, mask)
      if (Object.keys(nested).length) result[key] = nested
    } else if (portableOverlayValue(value, key)) result[key] = structuredClone(value)
  }
  return result
}

/** Retaining masked leaves must not reorder existing YAML keys into unrelated merge conflicts. */
function orderedSettings(settings, previous) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) return settings
  const prior = previous !== null && typeof previous === 'object' && !Array.isArray(previous) ? previous : {}
  return Object.fromEntries([...new Set([...Object.keys(prior), ...Object.keys(settings)])].filter(key => Object.hasOwn(settings, key)).map(key => [key, orderedSettings(settings[key], prior[key])]))
}

/** Compute portable settings without reading or writing Home; explicit local overrides retain prior portable shared values. */
export function exportSharedSettings({ settings, previous = {}, localOnly }) {
  const hardMask = { ...MACHINE_SETTINGS, ...MACHINE_DECLARATIONS, ...Object.fromEntries([...localOnly.names, ...localOnly.entryIds, ...(localOnly.profileEntryIds ?? [])].map(id => [id, null])) }
  const current = sharedSettings(sharedSettings(settings, hardMask), localOnly.settingsMask)
  const portable = sharedSettings(deepMerge(current, retainedOverlaySettings(previous, localOnly.settings)), hardMask)
  for (const id of localOnly.profileEntryIds ?? []) {
    if (Object.hasOwn(previous, id)) portable[id] = structuredClone(previous[id])
  }
  return orderedSettings(portable, deepMerge(previous, settings))
}

function encryptionKey(dshHomePath, supplied, create = true) {
  if (typeof supplied === 'string' && supplied !== '') return supplied
  if (typeof process.env.DSH_PRIVATE_SYNC_KEY === 'string' && process.env.DSH_PRIVATE_SYNC_KEY !== '') return process.env.DSH_PRIVATE_SYNC_KEY
  const path = join(resolve(dshHomePath), PRIVATE_SYNC_KEY_FILENAME)
  if (existsSync(path)) return readFileSyncText(path).trim()
  if (!create) throw new Error('Private sync key is missing; restore the key before importing')
  const generated = randomBytes(32).toString('base64url')
  writeFileSync(path, `${generated}\n`, { encoding: 'utf8', mode: 0o600 })
  return generated
}

function readFileSyncText(path) {
  return readFileSync(path, 'utf8')
}

/** Encrypt a credentials document for storage in the private data repository. */
export function encryptCredentials(contents, secret) {
  if (typeof secret !== 'string' || secret === '') throw new TypeError('Private sync encryption key is required')
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(secret, salt, 32)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(contents, 'utf8'), cipher.final()])
  return {
    schemaVersion: 1,
    algorithm: 'aes-256-gcm+scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  }
}

/** Decrypt a credentials document from the private data repository. */
export function decryptCredentials(payload, secret) {
  if (payload?.schemaVersion !== 1 || payload?.algorithm !== 'aes-256-gcm+scrypt') throw new TypeError('Unsupported private credentials document')
  if (typeof secret !== 'string' || secret === '') throw new TypeError('Private sync encryption key is required')
  const key = scryptSync(secret, Buffer.from(payload.salt, 'base64'), 32)
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, 'base64')), decipher.final()]).toString('utf8')
}

function profileInventory(manifest, localOnly) {
  const bundles = Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles.filter(name => !localOnly.names.has(name)) : []
  const dependencies = manifest?.dependencies !== null && typeof manifest?.dependencies === 'object'
    ? Object.entries(manifest.dependencies).filter(([name]) => !name.startsWith('@deepseek-ai/') && !localOnly.names.has(name)).map(([name, specifier]) => ({ name, specifier }))
    : []
  if (dependencies.some(row => /^(?:link:|file:|workspace:)/.test(row.specifier))) throw new Error('A local-only dependency must be declared in private-sync.local.yaml localOnlyPlugins before export')
  return { bundles, dependencies }
}

/** Read literal profile entry values after DSH moves settings into its patch. */
function settingsFromProfile(source) {
  const rows = profilePatchRows(source)
  return Object.fromEntries(rows.filter(row => typeof row?.id === 'string' && row.config !== null && typeof row.config === 'object' && !Array.isArray(row.config)).map(row => [row.id, row.config]))
}

function profilePatchRows(source) {
  if (source === '') return []
  const document = parseDocument(source)
  if (document.errors.length) throw new TypeError('Invalid profile patch YAML')
  const rows = document.toJS()
  if (!Array.isArray(rows)) throw new TypeError('Profile patch must be an array')
  return rows
}

function validateProfileEntryOwnership(rows, localOnly) {
  const ids = localOnly.profileEntryIds
  const seen = new Set()
  function visit(entries, groupConfig = false, localOwner = false) {
    for (const entry of entries) {
      const belongsToLocalPlugin = localOwner || selectLocalPatchRows([{ ...entry, insert: undefined }], localOnly, true).length > 0
      if (ids.has(entry?.id)) {
        if (groupConfig || Array.isArray(entry.insert) || seen.has(entry.id) || belongsToLocalPlugin) {
          throw new Error('Ambiguous machine-local profile entry: ' + entry.id)
        }
        seen.add(entry.id)
      }
      if (Array.isArray(entry?.insert)) visit(entry.insert, groupConfig, belongsToLocalPlugin)
      if (entry?.group && Array.isArray(entry.config)) visit(entry.config, true, belongsToLocalPlugin)
    }
  }
  visit(rows)
}

/** Replace protected rows with the owner's raw rows, including explicit absence and insert placement. */
function retainProfileEntries(rows, ownerRows, localOnly) {
  if (!localOnly.profileEntryIds?.size) return rows
  validateProfileEntryOwnership(rows, localOnly)
  validateProfileEntryOwnership(ownerRows, localOnly)
  const selection = { entryIds: localOnly.profileEntryIds, names: new Set() }
  function identity(row) {
    return Array.isArray(row?.insert) ? [row.id ?? null, row.insert.map(identity)] : [row?.id ?? null, row?.name ?? null]
  }
  function retain(current, owner) {
    const result = selectLocalPatchRows(current, selection, false)
    for (const [index, row] of owner.entries()) {
      const [held] = selectLocalPatchRows([row], selection, true)
      if (held === undefined) continue
      const [ordinary] = selectLocalPatchRows([row], selection, false)
      if (ordinary === undefined) {
        result.splice(index, 0, held)
        continue
      }
      // A mixed insert has a stable counterpart only when its unprotected entry identities match.
      const anchor = JSON.stringify(identity(ordinary))
      const matches = result.flatMap((entry, i) => Array.isArray(entry?.insert) && JSON.stringify(identity(entry)) === anchor ? [i] : [])
      if (matches.length !== 1) throw new Error('Ambiguous machine-local profile insert group')
      const position = matches[0]
      result[position] = { ...result[position], insert: retain(result[position].insert, row.insert) }
    }
    return result
  }
  return retain(rows, ownerRows)
}

async function exportSharedCredentials(dshHome, path, encryptionSecret) {
  const files = Object.fromEntries(await Promise.all(CREDENTIAL_FILES.map(async file => [file, (await readText(join(dshHome, file))) || null])))
  const contents = JSON.stringify({ schemaVersion: 1, files })
  const secret = encryptionKey(dshHome, encryptionSecret)
  if (existsSync(path)) {
    const existing = JSON.parse(await readText(path, true))
    if (decryptCredentials(existing, secret) === contents) return
  }
  await writeAtomic(path, `${JSON.stringify(encryptCredentials(contents, secret), null, 2)}\n`, 0o600)
}

/** Export portable DSH configuration, retaining the shared credential snapshot when opted out. */
export async function exportPrivateEnvironment({ dshHomePath, dataRootPath, profile = 'web', encryptionSecret, localOnly } = {}) {
  const dshHome = resolve(dshHomePath || join(homedir(), '.dsh'))
  localOnly ??= readMachineLocalSettings(dshHome)
  const safeProfile = requireProfile(profile)
  const paths = privateEnvironmentPaths(dataRootPath, safeProfile)
  const profileDir = join(dshHome, 'profiles', safeProfile)
  const settingsSource = await readText(join(dshHome, 'settings.yaml'))
  const profilePatchSource = await readText(join(profileDir, 'cordis.patch.yml'))
  const profileConfig = settingsSource === ''
  const effectiveSettings = profileConfig
    ? settingsFromProfile(profilePatchSource)
    : parseMapping(settingsSource, 'DSH settings')
  const profileManifest = JSON.parse(await readText(join(profileDir, 'package.json'), true))
  const previousManifestSource = await readText(paths.manifest)
  const previousManifest = previousManifestSource === '' ? {} : JSON.parse(previousManifestSource)
  let previousSettings = {}
  if (previousManifestSource !== '') {
    if (![1, PRIVATE_ENVIRONMENT_SCHEMA_VERSION].includes(previousManifest.schemaVersion) || !profilesShareEnvironment(previousManifest.profile, safeProfile) || previousManifest.included?.settings !== true) throw new TypeError('Previous shared environment manifest is invalid for this profile')
    previousSettings = normalizeSettings(parseMapping(await readText(paths.settings, true), 'Previous shared DSH settings'))
  }
  const inventory = profileInventory(profileManifest, localOnly)
  const bundles = retainSharedPluginPins(inventory.bundles, previousManifest.bundles ?? [], localOnly.pins, name => name)
  const dependencies = retainSharedPluginPins(inventory.dependencies, previousManifest.dependencies ?? [], localOnly.pins, entry => entry.name)
  const portableSettings = exportSharedSettings({ settings: effectiveSettings, previous: previousSettings, localOnly })
  const profileRows = profilePatchRows(profilePatchSource)
  if (localOnly.profileEntryIds?.size) validateProfileEntryOwnership(profileRows, localOnly)
  const previousProfileRows = localOnly.profileEntryIds?.size && previousManifest.included?.profilePatch
    ? profilePatchRows(await readText(privateEnvironmentPaths(paths.root, previousManifest.profile).profilePatch, true))
    : []
  const portableProfileRows = selectLocalPatchRows(profileRows, localOnly, false).filter(entry => entry?.id !== 'webserver').map(entry => {
    if (!profileConfig || entry?.config === undefined) return entry
    const config = exportSharedSettings({ settings: { [entry.id]: entry.config }, previous: previousSettings, localOnly })[entry.id]
    const result = { ...entry }
    if (config === undefined) delete result.config
    else result.config = config
    return result
  })
  const sharedProfileRows = retainProfileEntries(portableProfileRows, previousProfileRows, localOnly)
  const agentPresets = await exportAgentPresets(dshHome, paths.root, previousManifest.agentPresets)

  await writeAtomic(paths.settings, stringify(portableSettings))
  const included = {
    instructions: await copyOptional(join(dshHome, 'AGENTS.md'), paths.instructions),
    homePatch: await copyOptional(join(dshHome, 'cordis.patch.yml'), paths.homePatch),
    profilePatch: profilePatchSource !== '' || sharedProfileRows.length > 0,
  }
  const deleted = Object.keys(included).filter(key => !included[key] && (previousManifest.included?.[key] === true || previousManifest.deleted?.includes(key)))
  for (const key of deleted) await rm(paths[key], { force: true })
  if (included.homePatch) {
    const patch = profilePatchRows(await readText(paths.homePatch, true))
    await writeAtomic(paths.homePatch, stringify(selectLocalPatchRows(patch, localOnly, false)))
  }
  if (included.profilePatch) await writeAtomic(paths.profilePatch, stringify(sharedProfileRows))

  if (!localOnly.preserveLocalCredentials) await exportSharedCredentials(dshHome, paths.credentials, encryptionSecret)
  const credentials = !localOnly.preserveLocalCredentials || previousManifest.included?.credentials === true
  const credentialsFormat = localOnly.preserveLocalCredentials ? previousManifest.credentialsFormat : 'files-v1'

  const manifest = {
    schemaVersion: PRIVATE_ENVIRONMENT_SCHEMA_VERSION,
    ...(credentialsFormat === undefined ? {} : { credentialsFormat }),
    ...(profileConfig ? { settingsStorage: 'profile-config' } : {}),
    agentPresets,
    deleted,
    profile: safeProfile,
    bundles,
    dependencies,
    settingsNamespaces: Object.keys(portableSettings).sort(),
    included: { settings: true, credentials, ...included },
  }
  await writeAtomic(paths.manifest, `${JSON.stringify(manifest, null, 2)}\n`)
  return { action: 'exported', paths, manifest }
}

/** Validate all incoming files and decrypt credentials without changing the DSH home. */
export async function preparePrivateEnvironment({ dshHomePath, dataRootPath, profile = 'web', encryptionSecret, localOnly, preserveCurrentLocalSettings = false } = {}) {
  const dshHome = resolve(dshHomePath || join(homedir(), '.dsh'))
  localOnly ??= readMachineLocalSettings(dshHome)
  const safeProfile = requireProfile(profile)
  let paths = privateEnvironmentPaths(dataRootPath, safeProfile)
  const profileDir = join(dshHome, 'profiles', safeProfile)
  const manifest = JSON.parse(await readText(paths.manifest, true))
  if (![1, PRIVATE_ENVIRONMENT_SCHEMA_VERSION].includes(manifest.schemaVersion) || !profilesShareEnvironment(manifest.profile, safeProfile)) {
    throw new TypeError('Private environment manifest does not match the requested profile')
  }
  paths = privateEnvironmentPaths(dataRootPath, manifest.profile)

  const retainedSettingsIds = [...localOnly.entryIds, ...(localOnly.profileEntryIds ?? [])]
  const snapshotSettings = sharedSettings(normalizeSettings(parseMapping(await readText(paths.settings, true), 'Private DSH settings')), { ...MACHINE_DECLARATIONS, ...Object.fromEntries(retainedSettingsIds.map(id => [id, null])) })
  const currentSource = await readText(join(dshHome, 'settings.yaml'))
  const profileConfig = manifest.settingsStorage === 'profile-config' || (currentSource === '' && existsSync(join(dshHome, 'settings.yaml.imported')))
  const currentSettings = currentSource === '' && profileConfig
    ? settingsFromProfile(await readText(join(profileDir, 'cordis.patch.yml')))
    : currentSource === '' ? {} : parseMapping(currentSource, 'Current DSH settings')
  const retainedSettings = Object.fromEntries(retainedSettingsIds.filter(id => Object.hasOwn(currentSettings, id)).map(id => [id, currentSettings[id]]))
  const settingsOverrides = Object.fromEntries(Object.entries(localOnly.settings).filter(([id]) => !localOnly.profileEntryIds?.has(id)))
  const configuredLocal = preserveCurrentLocalSettings
    ? deepMerge(settingsOverrides, pickMachineSettings(currentSettings, settingsOverrides))
    : settingsOverrides
  const localOverlay = deepMerge(deepMerge(pickMachineSettings(currentSettings), configuredLocal), retainedSettings)
  const writes = profileConfig ? [] : [{ path: join(dshHome, 'settings.yaml'), contents: stringify(deepMerge(sharedSettings(snapshotSettings, MACHINE_SETTINGS), localOverlay)) }]
  const imported = {}
  imported.agentPresets = Object.hasOwn(manifest, 'agentPresets')
  if (imported.agentPresets) writes.push(...await prepareAgentPresets(dshHome, paths.root, manifest.agentPresets))
  for (const [key, target] of Object.entries({ instructions: join(dshHome, 'AGENTS.md'), homePatch: join(dshHome, 'cordis.patch.yml'), profilePatch: join(profileDir, 'cordis.patch.yml') })) {
    if (typeof manifest.included?.[key] !== 'boolean') throw new TypeError(`Private environment inclusion flag is missing: ${key}`)
    imported[key] = manifest.included[key]
    if (!imported[key]) {
      if (manifest.deleted?.includes(key)) {
        const source = key === 'instructions' ? '' : await readText(target)
        const rows = profilePatchRows(source)
        const retained = selectLocalPatchRows(rows, localOnly, true)
        const keep = key === 'profilePatch' ? retainProfileEntries(retained, rows, localOnly) : retained
        writes.push({ path: target, contents: keep.length ? stringify(keep) : null })
      }
      continue
    }
    let contents = await readText(paths[key], true)
    if (key !== 'instructions') {
      const document = parseDocument(contents)
      if (document.errors.length > 0) throw new Error(`Invalid ${key}: ${document.errors[0].message}`)
    }
    if (key === 'homePatch') {
      const current = await readText(target)
      contents = stringify([...selectLocalPatchRows(parseDocument(contents).toJS(), localOnly, false), ...selectLocalPatchRows(current === '' ? [] : parseDocument(current).toJS(), localOnly, true)])
    }
    if (key === 'profilePatch') {
      const current = await readText(target)
      const local = profilePatchRows(current)
      const incoming = profilePatchRows(contents)
      if (localOnly.profileEntryIds?.size) validateProfileEntryOwnership(incoming, localOnly)
      if (profileConfig) {
        const settings = deepMerge(sharedSettings(snapshotSettings, MACHINE_SETTINGS), localOverlay)
        for (const [id, config] of Object.entries(settings)) {
          if (localOnly.profileEntryIds?.has(id)) continue
          let row = incoming.find(entry => entry?.id === id)
          if (row === undefined) { row = { id }; incoming.push(row) }
          row.config = deepMerge(row.config ?? {}, config)
        }
      }
      const portable = selectLocalPatchRows(incoming, localOnly, false).filter(entry => entry?.id !== 'webserver')
      const retained = retainProfileEntries(portable, local, localOnly)
      contents = stringify([...retained, ...local.filter(entry => entry?.id === 'webserver'), ...selectLocalPatchRows(local, localOnly, true)])
    }
    writes.push({ path: target, contents })
  }
  let credentials = false
  if (typeof manifest.included?.credentials !== 'boolean') throw new TypeError('Private environment credentials inclusion flag is missing')
  if (manifest.included.credentials) {
    const payload = JSON.parse(await readText(paths.credentials, true))
    const secret = encryptionKey(dshHome, encryptionSecret, false)
    const contents = decryptCredentials(payload, secret)
    if (manifest.credentialsFormat === 'files-v1') {
      const envelope = JSON.parse(contents)
      if (envelope.schemaVersion !== 1 || envelope.files === null || typeof envelope.files !== 'object' || Object.keys(envelope.files).some(path => !CREDENTIAL_FILES.includes(path))) throw new Error('Invalid encrypted credential file list')
      for (const path of CREDENTIAL_FILES) {
        const value = envelope.files[path]
        if (value !== null && typeof value !== 'string') throw new Error(`Missing credential file state: ${path}`)
        if (value !== null) {
          if (path.endsWith('.yaml')) parseMapping(value, 'Private credentials')
          else JSON.parse(value)
        }
        if (!localOnly.preserveLocalCredentials) writes.push({ path: join(dshHome, path), contents: value, mode: 0o600 })
      }
    } else if (manifest.credentialsFormat === undefined) {
      parseMapping(contents, 'Private credentials')
      if (!localOnly.preserveLocalCredentials) writes.push({ path: join(dshHome, '.credentials.yaml'), contents, mode: 0o600 })
    } else throw new Error('Unsupported credential format')
    credentials = !localOnly.preserveLocalCredentials
  }
  return { paths, manifest, writes, imported: { settings: true, credentials, ...imported } }
}

/** Import only after every incoming file and credential has passed validation. */
export async function importPrivateEnvironment(options = {}) {
  const prepared = await preparePrivateEnvironment(options)
  const previous = await Promise.all(prepared.writes.map(async entry => {
    try {
      return { ...entry, contents: await readFile(entry.path), mode: (await stat(entry.path)).mode & 0o777 }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return { ...entry, contents: null }
    }
  }))
  const applied = []
  try {
    for (let index = 0; index < prepared.writes.length; index++) {
      const entry = prepared.writes[index]
      if (entry.contents === null) await rm(entry.path, { force: true })
      else await writeAtomic(entry.path, entry.contents, entry.mode)
      applied.push(previous[index])
    }
  } catch (error) {
    const failures = [error]
    for (const entry of applied.reverse()) {
      try {
        if (entry.contents === null) await rm(entry.path, { force: true })
        else await writeAtomic(entry.path, entry.contents, entry.mode)
      } catch (restoreError) {
        failures.push(restoreError)
      }
    }
    if (failures.length > 1) throw new AggregateError(failures, 'Configuration import failed and rollback is incomplete')
    throw error
  }
  return { action: 'imported', paths: prepared.paths, manifest: prepared.manifest, imported: prepared.imported }
}

/** Export or import a private DSH environment. */
export async function synchronizePrivateEnvironment(options) {
  if (options?.mode === 'Export') return exportPrivateEnvironment(options)
  if (options?.mode === 'Import') return importPrivateEnvironment(options)
  throw new TypeError(`Unsupported private environment synchronization mode: ${String(options?.mode)}`)
}

function argument(name) {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await synchronizePrivateEnvironment({
    mode: argument('--mode'),
    dshHomePath: argument('--dsh-home'),
    dataRootPath: argument('--data-root'),
    profile: argument('--profile') ?? 'web',
  })
  console.log(JSON.stringify(result))
}
