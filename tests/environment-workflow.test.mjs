import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { chooseEnvironmentConflict, environmentState, synchronizeEnvironment } from '../lib/environment-workflow.js'
import { importPrivateEnvironmentRepository, publishPrivateEnvironmentRepository } from '../lib/private-plugin-manager.js'
import { importPrivateEnvironment } from '../scripts/private-environment-sync.mjs'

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
