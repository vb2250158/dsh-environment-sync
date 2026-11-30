import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parse, stringify } from 'yaml'
import { chooseEnvironmentConflict, environmentState, synchronizeEnvironment } from '../lib/environment-workflow.js'
import { importPrivateEnvironmentRepository, publishPrivateEnvironmentRepository } from '../lib/private-plugin-manager.js'
import { importPrivateEnvironment } from '../scripts/private-environment-sync.mjs'
import { prepareThirdPartyPlugins } from '../scripts/sync-third-party-plugins.mjs'

test('two real Git clones preserve changes, resolve conflicts and resume failed application', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-git-workflow-'))
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  try {
    const remote = join(root, 'remote.git'), a = join(root, 'a'), b = join(root, 'b')
    mkdirSync(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, a)
    writeFileSync(join(a, 'settings.yaml'), 'theme: blue\n')
    git(a, 'add', 'settings.yaml')
    git(a, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-m', 'initial')
    git(a, 'push', '-u', 'origin', 'main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, b)
    const computers = [a, b].map(repository => ({ repository, home: join(repository, '..', repository === a ? 'home-a' : 'home-b'), profile: 'web' }))
    let localA = 'theme: red\n', localB = '', fail = false, applyingUpload
    const runA = upload => synchronizeEnvironment({ ...computers[0], upload, exportSnapshot: async () => writeFileSync(join(a, 'settings.yaml'), localA), applySnapshot: async () => { localA = readFileSync(join(a, 'settings.yaml'), 'utf8') } })
    const runB = upload => synchronizeEnvironment({ ...computers[1], upload, exportSnapshot: async () => writeFileSync(join(b, 'settings.yaml'), localB), applySnapshot: async ({ upload: mode }) => { applyingUpload = mode; if (fail) throw new Error('fixture installation failed'); localB = readFileSync(join(b, 'settings.yaml'), 'utf8') } })
    await runA(true)
    await runB(false)
    assert.equal(applyingUpload, false)
    assert.equal(localB, 'theme: red\n')
    localA = 'theme: green\n'; localB = 'theme: yellow\n'
    await runA(true)
    const conflict = await runB(false)
    assert.equal(conflict.state, 'conflict')
    assert.deepEqual(conflict.conflicts, ['settings.yaml'])
    assert.equal(localB, 'theme: yellow\n')
    await chooseEnvironmentConflict({ ...computers[1], path: 'settings.yaml', side: 'remote' })
    fail = true
    await assert.rejects(runB(false), /fixture installation failed/)
    assert.equal(environmentState(computers[1].home, 'web').phase, 'applying')
    fail = false
    await runB(true)
    assert.equal(applyingUpload, false)
    assert.equal(localB, 'theme: green\n')
    await runB(true)
    assert.equal(applyingUpload, true)
    const head = git(b, 'rev-parse', 'HEAD')
    await runB(false)
    assert.equal(git(b, 'rev-parse', 'HEAD'), head)
    assert.equal(git(b, 'status', '--porcelain'), '')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('preset files upload, merge, resolve file conflicts and propagate deletion through Git', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-preset-git-'))
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  try {
    const remote = join(root, 'remote.git'), a = join(root, 'a'), b = join(root, 'b')
    mkdirSync(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, a)
    writeFileSync(join(a, 'settings.yaml'), 'theme: blue\n')
    git(a, 'add', 'settings.yaml')
    git(a, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-m', 'initial')
    git(a, 'push', '-u', 'origin', 'main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, b)
    const computers = [a, b].map(repository => ({ repository, home: join(root, repository === a ? 'home-a' : 'home-b'), profile: 'web' }))
    const path = '.agent-presets/sample/agent.cordis.yml'
    const asset = '.agent-presets/sample/说明.md'
    let localA = '[]\n', localB = '', deleted = false
    const run = (index, upload) => synchronizeEnvironment({ ...computers[index], upload,
      exportSnapshot: async () => {
        const repository = computers[index].repository
        if (index === 0 && deleted) { rmSync(join(repository, path)); rmSync(join(repository, asset)); return }
        mkdirSync(join(repository, '.agent-presets/sample'), { recursive: true })
        writeFileSync(join(repository, path), index === 0 ? localA : localB)
        writeFileSync(join(repository, asset), '# 可携带说明\n')
      },
      applySnapshot: async () => {
        if (index === 1) localB = readFileSync(join(b, path), 'utf8')
      },
    })
    await run(0, true)
    await run(1, false)
    assert.equal(localB, '[]\n')
    localA = '- id: remote\n'; localB = '- id: local\n'
    await run(0, true)
    const conflict = await run(1, false)
    assert.deepEqual(conflict.conflicts, [path])
    await chooseEnvironmentConflict({ ...computers[1], path, side: 'remote' })
    await run(1, true)
    assert.equal(localB, '- id: remote\n')
    assert.equal(git(b, 'show', `HEAD:${asset}`), '# 可携带说明')
    deleted = true
    await run(0, true)
    assert.equal(git(a, 'ls-files', '--', '.agent-presets'), '')
    assert.equal(git(a, 'status', '--porcelain'), '')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a credential-local computer receives and publishes through the applied Git baseline', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-credentials-git-'))
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const remote = join(root, 'remote.git')
  const a = join(root, 'a'), b = join(root, 'b')
  const credentials = '.credentials.yaml', subscriptions = 'plugins/subscriptions/auth.json'
  const sharedSettings = 'appearance:\n  theme: dark\n'
  const localCredentials = 'fixture: active-local\n'
  const localSubscriptions = '{"fixture":"active-local"}\n'
  const encryptionSecret = 'fake-test-key'
  const computer = repository => ({ home: join(root, 'home-' + (repository === a ? 'a' : 'b')), repository, profile: 'web' })
  const write = (machine, file, contents) => writeFileSync(join(machine.home, file), contents)
  const read = (machine, file) => readFileSync(join(machine.home, file), 'utf8')
  const run = ({ home, repository, profile }, upload) => {
    const config = { dataRemoteUrl: remote, dataLocalPath: repository }
    return (upload ? publishPrivateEnvironmentRepository : importPrivateEnvironmentRepository)(config, { dshHome: home, profile })
  }
  try {
    mkdirSync(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, a)
    git(a, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '--allow-empty', '-m', 'initial')
    git(a, 'push', '-u', 'origin', 'main')
    const source = computer(a), target = computer(b)
    for (const machine of [source, target]) {
      mkdirSync(join(machine.home, 'profiles/web'), { recursive: true })
      mkdirSync(join(machine.home, 'plugins/subscriptions'), { recursive: true })
      write(machine, 'profiles/web/package.json', JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
      write(machine, 'private-sync.key', encryptionSecret)
    }
    write(source, 'settings.yaml', sharedSettings)
    write(source, credentials, 'fixture: shared-first\n')
    write(source, subscriptions, '{"fixture":"shared-first"}\n')
    assert.equal((await run(source, true)).operation.state, 'succeeded')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, b)
    write(target, 'private-sync.local.yaml', 'preserveLocalCredentials: true\n')
    write(target, credentials, localCredentials)
    write(target, subscriptions, localSubscriptions)
    write(target, 'private-sync.key', 'wrong-fixture-key')
    await assert.rejects(run(target, false), /decrypt|authenticate|wrong/i)
    write(target, 'private-sync.key', encryptionSecret)
    assert.equal(read(target, credentials), localCredentials)
    assert.equal(read(target, subscriptions), localSubscriptions)
    assert.equal((await run(target, false)).operation.state, 'succeeded')
    assert.equal(read(target, 'settings.yaml'), sharedSettings)
    const firstApplied = environmentState(target.home, 'web').appliedCommit
    const firstCiphertext = git(remote, 'rev-parse', 'main:credentials.enc.json')

    write(source, credentials, 'fixture: shared-next\n')
    rmSync(join(source.home, subscriptions))
    assert.equal((await run(source, true)).operation.state, 'succeeded')
    const nextCiphertext = git(remote, 'rev-parse', 'main:credentials.enc.json')
    assert.notEqual(nextCiphertext, firstCiphertext)
    git(b, 'pull', '--ff-only')
    assert.notEqual(firstApplied, git(b, 'rev-parse', 'HEAD'))
    write(target, 'settings.yaml', 'appearance:\n  theme: light\n')
    assert.equal((await run(target, false)).operation.state, 'succeeded')
    assert.equal(read(target, credentials), localCredentials)
    assert.equal(read(target, subscriptions), localSubscriptions)
    assert.equal((await run(target, true)).operation.state, 'succeeded')
    assert.equal(git(remote, 'rev-parse', 'main:credentials.enc.json'), nextCiphertext)
    assert.equal(git(remote, 'show', 'main:settings.yaml'), 'appearance:\n  theme: light')
    assert.equal(git(remote, 'ls-tree', '--name-only', 'main', 'private-sync.local.yaml', credentials, subscriptions), '')
    const state = environmentState(target.home, 'web')
    assert.equal(state.phase, 'ready')
    assert.equal(state.appliedCommit, git(remote, 'rev-parse', 'main'))

    // With the option off, the original credential replacement and deletion still apply.
    write(target, 'private-sync.local.yaml', 'preserveLocalCredentials: false\n')
    await importPrivateEnvironment({ dshHomePath: target.home, dataRootPath: target.repository, encryptionSecret })
    assert.equal(read(target, credentials), 'fixture: shared-next\n')
    assert.throws(() => read(target, subscriptions), { code: 'ENOENT' })
  } finally { rmSync(root, { recursive: true, force: true }) }
})


test('normal receive and publish keep divergent local pins and upstream shared records', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-shared-pin-git-'))
  const remote = join(root, 'remote.git')
  const a = join(root, 'a'), b = join(root, 'b')
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const computer = (repository, name) => ({ repository, home: join(root, name), profile: 'web' })
  const source = computer(a, 'source-home'), target = computer(b, 'target-home')
  const held = 'fixture-held', removed = 'fixture-removed', remoteOnly = 'fixture-remote-only'
  const manager = 'dsh-environment-sync'
  const heldNames = [held, removed, remoteOnly]
  const write = (home, file, contents) => {
    const path = join(home, file)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, contents)
  }
  const json = (home, file, value) => write(home, file, JSON.stringify(value, null, 2) + '\n')
  const install = ({ home }, versions, bundles = Object.keys(versions)) => {
    json(home, 'profiles/web/package.json', { dependencies: versions, dsh: { profile: { bundles } } })
    for (const [name, version] of Object.entries(versions)) {
      json(home, 'profiles/web/node_modules/' + name + '/package.json', { name, version, type: 'module', main: 'index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } })
      write(home, 'profiles/web/node_modules/' + name + '/index.js', 'export {}\n')
    }
  }
  const run = ({ home, repository, profile }, upload) => {
    const config = { dataRemoteUrl: remote, dataLocalPath: repository }
    return (upload ? publishPrivateEnvironmentRepository : importPrivateEnvironmentRepository)(config, { dshHome: home, profile })
  }
  const shared = file => JSON.parse(git(remote, 'show', 'main:' + file))
  const pinRows = () => shared('config/plugins.json').plugins.filter(entry => heldNames.includes(entry.name))
  const inventory = () => {
    const manifest = shared('environment.json')
    return {
      dependencies: manifest.dependencies.filter(entry => heldNames.includes(entry.name)),
      bundles: manifest.bundles.filter(name => heldNames.includes(name)),
    }
  }
  try {
    mkdirSync(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, a)
    git(a, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '--allow-empty', '-m', 'initial')
    git(a, 'push', '-u', 'origin', 'main')
    const localVersions = { [held]: '9.0.0', [removed]: '8.0.0', 'fixture-ordinary': '1.0.0', [manager]: '0.8.7' }
    const localBundles = [removed, 'fixture-ordinary', manager]
    install(source, { [held]: '1.0.0', [removed]: '1.0.0', 'fixture-ordinary': '1.0.0', [manager]: '0.8.5' })
    install(target, localVersions, localBundles)
    write(source.home, 'settings.yaml', 'appearance:\n  theme: dark\n')
    for (const machine of [source, target]) write(machine.home, 'private-sync.key', 'synthetic-shared-pin-key\n')
    const protect = names => write(target.home, 'private-sync.local.yaml', 'preserveLocalPluginPins: [' + names.join(', ') + ']\n')
    protect([...heldNames, manager])
    assert.equal((await run(source, true)).operation.state, 'succeeded')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, b)
    assert.equal((await run(target, false)).operation.state, 'succeeded')

    install(source, { [held]: '2.0.0', [remoteOnly]: '3.0.0', 'fixture-ordinary': '1.0.0', [manager]: '0.8.5' }, [held, held, remoteOnly, 'fixture-ordinary', manager])
    assert.equal((await run(source, true)).operation.state, 'succeeded')
    const heldSharedRows = pinRows()
    const heldInventory = inventory()
    assert.deepEqual(heldSharedRows.map(({ name, version }) => [name, version]), [[held, '2.0.0'], [remoteOnly, '3.0.0']])
    assert.deepEqual(heldInventory.bundles, [held, held, remoteOnly])
    git(b, 'pull', '--ff-only')
    const prepared = prepareThirdPartyPlugins({ profileDir: join(target.home, 'profiles/web'), repositoryPath: b })
    assert.deepEqual(prepared.plugins.filter(entry => heldNames.includes(entry.name)), heldSharedRows)
    assert.equal(prepared.plugins.find(entry => entry.name === manager).version, '0.8.5')
    assert.equal(git(b, 'status', '--porcelain'), '')
    write(target.home, 'settings.yaml', 'appearance:\n  theme: light\n')
    assert.equal((await run(target, false)).operation.state, 'succeeded')
    assert.deepEqual(JSON.parse(readFileSync(join(target.home, 'profiles/web/package.json'), 'utf8')), {
      dependencies: localVersions, dsh: { profile: { bundles: localBundles } },
    })
    protect(heldNames)
    assert.equal((await run(target, true)).operation.state, 'succeeded')
    assert.equal(shared('config/plugins.json').plugins.find(entry => entry.name === manager).version, '0.8.7')
    assert.deepEqual(pinRows(), heldSharedRows)
    assert.deepEqual(inventory(), heldInventory)
    assert.equal(git(remote, 'show', 'main:settings.yaml'), 'appearance:\n  theme: light')
    assert.equal(git(remote, 'ls-tree', '--name-only', 'main', 'private-sync.local.yaml'), '')
    const state = environmentState(target.home, 'web')
    assert.equal(state.phase, 'ready')
    assert.equal(state.appliedCommit, git(remote, 'rev-parse', 'main'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('stale pull and later publish protect profile rows and shared settings', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-profile-entry-git-'))
  const remote = join(root, 'remote.git'), a = join(root, 'a'), b = join(root, 'b')
  const profilePatch = 'profiles/web/cordis.patch.yml'
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const source = { repository: a, home: join(root, 'source-home') }
  const target = { repository: b, home: join(root, 'target-home') }
  const changed = 'fixture-toggle', localOnly = 'fixture-local-row', remoteOnly = 'fixture-shared-row', nested = 'fixture-inserted'
  const protectedRows = [changed, localOnly, remoteOnly, nested]
  const write = ({ home }, file, contents) => {
    const path = join(home, file)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, contents)
  }
  const readPatch = ({ home }) => parse(readFileSync(join(home, profilePatch), 'utf8'))
  const writePatch = (machine, rows) => write(machine, profilePatch, stringify(rows))
  const run = ({ repository, home }, upload) => {
    const config = { dataRemoteUrl: remote, dataLocalPath: repository }
    return (upload ? publishPrivateEnvironmentRepository : importPrivateEnvironmentRepository)(config, { dshHome: home, profile: 'web' })
  }
  const remotePatch = () => parse(git(remote, 'show', 'main:' + profilePatch))
  const comparison = rows => rows.filter(row => protectedRows.includes(row.id) || row.insert)
  const sharedPatch = revision => [
    { id: changed, disabled: false, config: { value: 'shared-' + revision, extra: true } },
    { id: remoteOnly, disabled: false, config: { value: 'shared-only' } },
    { insert: [
      { id: 'fixture-sibling', name: 'example-sibling' },
      { id: nested, name: 'example-inserted', config: { value: 'shared-inserted-' + revision } },
    ] },
    { id: 'fixture-portable', config: { value: revision } },
  ]
  const machinePatch = [
    { id: changed, disabled: true, isolate: ['fixture-scope'], config: { value: 'machine-private' } },
    { id: localOnly, disabled: true, config: { value: 'machine-private' } },
    { insert: [
      { id: nested, name: 'example-inserted', disabled: true, config: { value: 'machine-private' } },
      { id: 'fixture-sibling', name: 'example-sibling' },
    ] },
    { id: 'fixture-portable', config: { value: 'initial' } },
  ]
  try {
    mkdirSync(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, a)
    git(a, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '--allow-empty', '-m', 'initial')
    git(a, 'push', '-u', 'origin', 'main')
    for (const machine of [source, target]) {
      write(machine, 'profiles/web/package.json', JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
      write(machine, 'private-sync.key', 'synthetic-profile-entry-key\n')
    }
    writePatch(source, sharedPatch('initial'))
    assert.equal((await run(source, true)).operation.state, 'succeeded')
    git(root, 'clone', '--config', 'core.autocrlf=false', remote, b)
    writePatch(target, machinePatch)
    const existingOverlay = stringify({
      preserveLocalProfileEntries: protectedRows,
      preserveLocalCredentials: true,
      [changed]: { value: 'stale-config', staleExtra: true },
      [remoteOnly]: { value: 'stale-config' },
      'fixture-portable': { localOnlySetting: 'ordinary-override' },
    })
    write(target, 'private-sync.local.yaml', existingOverlay)
    assert.equal((await run(target, false)).operation.state, 'succeeded')
    const applied = environmentState(target.home, 'web')
    writePatch(source, sharedPatch('next'))
    assert.equal((await run(source, true)).operation.state, 'succeeded')

    // The previous export is already merged. This fixture resumes a conflict phase with a clean Git index.
    write(target, 'profiles/web/.dsh-environment-operation.json', JSON.stringify({
      ...applied, phase: 'conflict', conflictResumePhase: 'merging', upload: false,
    }))
    const pulled = await run(target, false)
    assert.equal(pulled.operation.state, 'succeeded')
    const retained = readPatch(target)
    assert.deepEqual(comparison(retained), comparison(machinePatch))
    assert.deepEqual(retained.find(row => row.id === 'fixture-portable').config, { value: 'next', localOnlySetting: 'ordinary-override' })
    assert.equal(environmentState(target.home, 'web').phase, 'ready')

    retained.find(row => row.id === 'fixture-portable').config.value = 'published'
    writePatch(target, retained)
    const ciphertext = git(remote, 'rev-parse', 'main:credentials.enc.json')
    assert.equal((await run(target, true)).operation.state, 'succeeded')
    const uploaded = remotePatch()
    assert.deepEqual(comparison(uploaded), comparison(sharedPatch('next')))
    const settings = parse(git(remote, 'show', 'main:settings.yaml'))
    assert.deepEqual(settings[changed], { value: 'shared-next', extra: true })
    assert.deepEqual(settings[remoteOnly], { value: 'shared-only' })
    assert.equal(settings['fixture-portable'].value, 'published')
    assert.equal(Object.hasOwn(settings, localOnly), false)
    assert.equal(git(remote, 'rev-parse', 'main:credentials.enc.json'), ciphertext)
    assert.equal(git(remote, 'ls-tree', '--name-only', 'main', 'private-sync.local.yaml'), '')
    assert.deepEqual(comparison(readPatch(target)), comparison(machinePatch))
    assert.equal(readFileSync(join(target.home, 'private-sync.local.yaml'), 'utf8'), existingOverlay)
    assert.equal(environmentState(target.home, 'web').appliedCommit, git(remote, 'rev-parse', 'main'))

    writePatch(target, [...readPatch(target), { id: changed, disabled: false }])
    const beforeRejectedPublish = git(remote, 'rev-parse', 'main')
    await assert.rejects(run(target, true), /Ambiguous machine-local profile entry: fixture-toggle/)
    assert.equal(git(b, 'status', '--porcelain'), '')
    assert.equal(git(remote, 'rev-parse', 'main'), beforeRejectedPublish)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
