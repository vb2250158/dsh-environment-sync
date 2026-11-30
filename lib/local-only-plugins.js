/** Machine declarations stay in private-sync.local.yaml and never enter shared snapshots. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDocument } from 'yaml'

/** Read local credential and package ownership together with the machine settings mask. */
export function readMachineLocalSettings(home) {
  const path = join(home, 'private-sync.local.yaml')
  const source = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const document = parseDocument(source === '' ? '{}' : source)
  const value = document.toJS()
  if (document.errors.length || value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Machine-local DSH settings overlay must be a YAML mapping')
  const { localOnlyPlugins = [], preserveLocalCredentials = false, preserveLocalPluginPins = [], preserveLocalProfileEntries = [], ...settings } = value
  if (typeof preserveLocalCredentials !== 'boolean') throw new TypeError('private-sync.local.yaml preserveLocalCredentials must be a boolean')
  if (!Array.isArray(localOnlyPlugins)) throw new TypeError('private-sync.local.yaml localOnlyPlugins must be an array')
  const names = new Set(), entryIds = new Set()
  const packageName = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/
  const canProtect = name => typeof name === 'string' && packageName.test(name) && !name.startsWith('@deepseek-ai/')
  const plugins = localOnlyPlugins.map(row => {
    if (row === null || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key => key !== 'name' && key !== 'entryIds') ||
      !canProtect(row.name) || row.name === 'dsh-environment-sync' || names.has(row.name) ||
      !Array.isArray(row.entryIds) || row.entryIds.some(id => typeof id !== 'string' || id.trim() === '' || id !== id.trim()) || new Set(row.entryIds).size !== row.entryIds.length) {
      throw new TypeError('private-sync.local.yaml localOnlyPlugins needs unique nonofficial package names and explicit entryIds arrays')
    }
    names.add(row.name)
    for (const id of row.entryIds) entryIds.add(id)
    return { name: row.name, entryIds: [...row.entryIds] }
  })
  if (!Array.isArray(preserveLocalPluginPins) || preserveLocalPluginPins.some(name => !canProtect(name) || names.has(name)) || new Set(preserveLocalPluginPins).size !== preserveLocalPluginPins.length) {
    throw new TypeError('private-sync.local.yaml preserveLocalPluginPins must contain unique nonofficial package names outside localOnlyPlugins')
  }
  if (!Array.isArray(preserveLocalProfileEntries) || preserveLocalProfileEntries.some(id => typeof id !== 'string' || !id || id.trim() !== id || id === 'webserver' || Object.hasOwn(Object.prototype, id) || entryIds.has(id)) || new Set(preserveLocalProfileEntries).size !== preserveLocalProfileEntries.length) {
    throw new TypeError('private-sync.local.yaml preserveLocalProfileEntries requires unique entry IDs outside localOnlyPlugins')
  }
  const pins = new Set(preserveLocalPluginPins)
  const profileEntryIds = new Set(preserveLocalProfileEntries)
  const settingsMask = { ...settings, localOnlyPlugins: null, preserveLocalCredentials: null, preserveLocalPluginPins: null, preserveLocalProfileEntries: null, ...Object.fromEntries([...entryIds].map(id => [id, null])) }
  return { plugins, names, entryIds, pins, profileEntryIds, settings, settingsMask, preserveLocalCredentials }
}

/** Export unheld records and retain held records in their previous shared positions. */
export function retainSharedPluginPins(current, previous, pins, nameOf) {
  if (!pins?.size) return current
  const result = current.filter(entry => !pins.has(nameOf(entry)))
  for (const [index, entry] of previous.entries()) {
    if (pins.has(nameOf(entry))) result.splice(index, 0, entry)
  }
  return result
}

/** Keep or remove explicitly declared entry IDs, including rows inside insert patches. */
export function selectLocalPatchRows(rows, localOnly, local) {
  if (!Array.isArray(rows)) throw new TypeError('Profile patch must be an array')
  return rows.flatMap(row => {
    if (localOnly.entryIds.has(row?.id) || (typeof row?.name === 'string' && [...localOnly.names].some(name => row.name === name || row.name.startsWith(name + '/')))) return local ? [row] : []
    if (Array.isArray(row?.insert)) {
      const insert = selectLocalPatchRows(row.insert, localOnly, local)
      return insert.length ? [{ ...row, insert }] : []
    }
    return local ? [] : [row]
  })
}
