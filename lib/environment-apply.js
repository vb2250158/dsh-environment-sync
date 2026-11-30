/** Keep configuration and plugin rollback in the same persistent application record. */
import { randomUUID } from 'node:crypto'
import { readMachineLocalSettings } from './local-only-plugins.js'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { importPrivateEnvironment, preparePrivateEnvironment } from '../scripts/private-environment-sync.mjs'
import { requireDesktopManager, syncThirdPartyPlugins } from '../scripts/sync-third-party-plugins.mjs'
import lockfile from 'proper-lockfile'
import { assertNoPendingTakeover } from './stale-takeover.js'
import { AGENT_PRESET_BASELINE_FILENAME, isAgentPresetPath, assertAgentPresetLocation } from './agent-preset-sync.js'

function save(path, value) {
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
}

/** Apply a snapshot, or restore the previous complete environment on any reported failure. */
export async function applyEnvironment(options) {
  options = { ...options, localOnly: options.localOnly ?? readMachineLocalSettings(resolve(options.dshHomePath)) }
  const profile = options.profile ?? 'web'
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(profile)) throw new Error('Invalid profile')
  if (profile === 'desktop') requireDesktopManager(options.desktopManager)
  const directory = join(resolve(options.dshHomePath), 'profiles', profile)
  mkdirSync(directory, { recursive: true })
  const release = await lockfile.lock(join(directory, '.dsh-environment-apply'), { realpath: false })
  try { assertNoPendingTakeover(directory); return await applyEnvironmentOnce(options) } finally { await release() }
}

async function applyEnvironmentOnce({ dshHomePath, dataRootPath, profile = 'web', sourceRoot, desktopManager, encryptionSecret, verify = async () => {}, restoreOnly = false, localOnly, preserveCurrentLocalSettings = false }) {
  const home = resolve(dshHomePath)
  const profileDir = join(home, 'profiles', profile)
  const journalPath = join(profileDir, '.dsh-environment-restore.json')
  const allowed = new Set(['settings.yaml', 'AGENTS.md', 'cordis.patch.yml', `profiles/${profile}/cordis.patch.yml`, '.credentials.yaml', 'plugins/subscriptions/auth.json', AGENT_PRESET_BASELINE_FILENAME])
  const restore = async journal => {
    if (journal.schemaVersion !== 1 || !Array.isArray(journal.files) || journal.files.some(entry => (!allowed.has(entry.path) && !isAgentPresetPath(entry.path)) || (entry.contents !== null && typeof entry.contents !== 'string') || (entry.encoding !== undefined && entry.encoding !== 'base64'))) throw new Error('Invalid environment recovery record')
    for (const entry of journal.files) if (isAgentPresetPath(entry.path)) await assertAgentPresetLocation(home, entry.path)
    for (const entry of journal.files) {
      const path = join(home, entry.path)
      if (entry.contents === null) { if (existsSync(path)) unlinkSync(path) }
      else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, entry.encoding === 'base64' ? Buffer.from(entry.contents, 'base64') : entry.contents, { mode: entry.mode ?? 0o600 }) }
    }
    await syncThirdPartyPlugins({ profileDir, repositoryPath: dataRootPath, profile, sourceRoot, desktopManager, localOnly, operationId: journal.id, restoreOnly: true })
    save(journalPath, { ...journal, state: 'restored' })
  }
  const pending = existsSync(journalPath) ? JSON.parse(readFileSync(journalPath, 'utf8')) : null
  if (restoreOnly) {
    if (pending === null) throw new Error('没有可恢复的环境记录')
    await restore(pending)
    return { restored: true }
  }
  if (pending?.state === 'applying' || pending?.state === 'restore-failed') await restore(pending)
  const prepared = await preparePrivateEnvironment({ dshHomePath: home, dataRootPath, profile, encryptionSecret, localOnly, preserveCurrentLocalSettings })
  const files = prepared.writes.map(entry => ({ path: relative(home, entry.path).replaceAll('\\', '/'), contents: existsSync(entry.path) ? readFileSync(entry.path).toString('base64') : null, encoding: 'base64', mode: existsSync(entry.path) ? statSync(entry.path).mode & 0o777 : 0o600 }))
  const journal = { schemaVersion: 1, id: randomUUID(), state: 'applying', files }
  save(journalPath, journal)
  try {
    await syncThirdPartyPlugins({ profileDir, repositoryPath: dataRootPath, profile, sourceRoot, desktopManager, localOnly, operationId: journal.id })
    await importPrivateEnvironment({ dshHomePath: home, dataRootPath, profile, encryptionSecret, localOnly, preserveCurrentLocalSettings })
    if (profile === 'desktop') {
      const available = await desktopManager.listBundles()
      if (!Array.isArray(prepared.manifest.bundles) || prepared.manifest.bundles.some(name => typeof name !== 'string')) throw new Error('Environment bundle selection must be an array of names')
      const selected = new Set(prepared.manifest.bundles)
      for (const bundle of available) {
        if ((bundle.name.startsWith('@deepseek-ai/') && !bundle.optional) || localOnly.names.has(bundle.name) || localOnly.pins?.has(bundle.name)) continue
        if (bundle.enabled === selected.has(bundle.name)) continue
        const result = await desktopManager.setBundleEnabled(bundle.name, selected.has(bundle.name))
        if (!['applied', 'restart-required'].includes(result.application)) throw new Error(`Desktop bundle selection failed: ${bundle.name}: ${result.error?.code ?? result.application}`)
      }
    }
    await verify()
    save(journalPath, { ...journal, state: 'succeeded' })
    return { restored: false }
  } catch (error) {
    try { await restore(journal) } catch (rollbackError) {
      save(journalPath, { ...journal, state: 'restore-failed' })
      throw new AggregateError([error, rollbackError], '环境应用与恢复均未完成；恢复点已保留，请重试。')
    }
    throw error
  }
}
