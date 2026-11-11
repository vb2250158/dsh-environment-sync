import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { chooseEnvironmentConflict, environmentConflictDetails, environmentState, synchronizeEnvironment } from '../lib/environment-workflow.js'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-applied-baseline-'))
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const remote = join(root, 'remote.git'), repository = join(root, 'local'), publisher = join(root, 'publisher'), home = join(root, 'home')
  mkdirSync(remote)
  git(remote, 'init', '--bare', '--initial-branch=main')
  git(root, 'clone', '--config', 'core.autocrlf=false', remote, repository)
  const put = (directory, path, value) => { mkdirSync(dirname(join(directory, path)), { recursive: true }); writeFileSync(join(directory, path), value) }
  const commit = (directory, message) => { git(directory, 'add', '-A'); git(directory, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-m', message); return git(directory, 'rev-parse', 'HEAD') }
  put(repository, 'settings.yaml', 'theme: blue\n')
  put(repository, 'AGENTS.md', 'original instructions\n')
  put(repository, 'cordis.patch.yml', 'old patch\n')
  put(repository, 'config/plugins.json', '{"package":"old"}\n')
  put(repository, 'agent/source.txt', 'unrelated tracked asset\n')
  const applied = commit(repository, 'initial')
  git(repository, 'push', '-u', 'origin', 'main')
  git(root, 'clone', '--config', 'core.autocrlf=false', remote, publisher)
  mkdirSync(join(home, 'profiles/web'), { recursive: true })
  const statePath = join(home, 'profiles/web/.dsh-environment-operation.json')
  const state = value => writeFileSync(statePath, JSON.stringify(value))
  state({ phase: 'ready', appliedCommit: applied })
  const publish = () => { const head = commit(publisher, 'remote update'); git(publisher, 'push'); git(repository, 'pull', '--ff-only'); return head }
  const options = { home, profile: 'web', repository, upload: false }
  const cleanup = () => rmSync(root, { recursive: true, force: true })
  return { root, git, repository, publisher, home, applied, put, commit, state, publish, options, cleanup }
}

test('advanced HEAD preserves unapplied remote fields, remote deletion and true local edits/deletions', async () => {
  const f = fixture()
  try {
    f.put(f.publisher, 'config/plugins.json', '{"package":"new"}\n')
    f.put(f.publisher, 'settings.yaml', 'theme: remote\n')
    f.put(f.publisher, 'agent/source.txt', 'remote tracked asset edit\n')
    rmSync(join(f.publisher, 'AGENTS.md'))
    const remote = f.publish()
    const result = await synchronizeEnvironment({ ...f.options,
      exportSnapshot: async directory => {
        assert.notEqual(directory, f.repository)
        assert.equal(readFileSync(join(directory, 'settings.yaml'), 'utf8'), 'theme: blue\n')
        assert.equal(readFileSync(join(directory, 'config/plugins.json'), 'utf8'), '{"package":"old"}\n')
        // The actual runtime still holds the old remote values.
        f.put(directory, 'settings.yaml', 'theme: blue\n')
        f.put(directory, 'config/plugins.json', '{"package":"old"}\n')
        f.put(directory, 'AGENTS.md', 'original instructions\n')
        rmSync(join(directory, 'cordis.patch.yml'))
        f.put(directory, 'profiles/web/cordis.patch.yml', 'local new patch\n')
      },
      applySnapshot: async () => {
        assert.equal(readFileSync(join(f.repository, 'settings.yaml'), 'utf8'), 'theme: remote\n')
        assert.equal(readFileSync(join(f.repository, 'config/plugins.json'), 'utf8'), '{"package":"new"}\n')
        assert.equal(existsSync(join(f.repository, 'AGENTS.md')), false)
        assert.equal(existsSync(join(f.repository, 'cordis.patch.yml')), false)
        assert.equal(readFileSync(join(f.repository, 'profiles/web/cordis.patch.yml'), 'utf8'), 'local new patch\n')
        assert.equal(readFileSync(join(f.repository, 'agent/source.txt'), 'utf8'), 'remote tracked asset edit\n')
      },
    })
    assert.equal(result.state, 'succeeded')
    assert.equal(f.git(f.repository, 'merge-base', '--is-ancestor', remote, 'HEAD'), '')
    assert.equal(f.git(f.repository, 'rev-parse', 'HEAD^2^'), f.applied)
    assert.equal(f.git(f.repository, 'status', '--porcelain'), '')
    assert.equal(environmentState(f.home, 'web').appliedCommit, f.git(f.repository, 'rev-parse', 'HEAD'))
  } finally { f.cleanup() }
})

test('advanced HEAD same-field conflict labels runtime as local and resumes remote fetch before apply', async () => {
  const f = fixture()
  try {
    f.put(f.publisher, 'settings.yaml', 'theme: remote\n')
    f.publish()
    let exports = 0, applies = 0
    const options = { ...f.options,
      exportSnapshot: async directory => { exports++; f.put(directory, 'settings.yaml', 'theme: local\n') },
      applySnapshot: async () => { applies++; assert.equal(readFileSync(join(f.repository, 'settings.yaml'), 'utf8'), 'theme: local\n'); assert.equal(readFileSync(join(f.repository, 'AGENTS.md'), 'utf8'), 'new remote instructions\n') },
    }
    assert.equal((await synchronizeEnvironment(options)).state, 'conflict')
    assert.equal(applies, 0)
    const details = await environmentConflictDetails(f.repository, f.options)
    assert.deepEqual(details, [{ path: 'settings.yaml', local: 'theme: local', remote: 'theme: remote' }])
    f.put(f.publisher, 'AGENTS.md', 'new remote instructions\n')
    f.commit(f.publisher, 'new remote while resolving')
    f.git(f.publisher, 'push')
    await chooseEnvironmentConflict({ ...f.options, path: 'settings.yaml', side: 'local' })
    assert.equal(environmentState(f.home, 'web').phase, 'merging')
    assert.equal((await synchronizeEnvironment(options)).state, 'succeeded')
    assert.equal(exports, 1)
    assert.equal(applies, 1)
  } finally { f.cleanup() }
})

test('advanced HEAD apply failure retries the original transaction without exporting again', async () => {
  const f = fixture()
  try {
    f.put(f.publisher, 'settings.yaml', 'theme: remote\n')
    f.publish()
    let exports = 0, fail = true
    const options = { ...f.options,
      exportSnapshot: async directory => { exports++; f.put(directory, 'AGENTS.md', 'local edit\n') },
      applySnapshot: async () => { if (fail) throw Error('fixture apply failure') },
    }
    await assert.rejects(synchronizeEnvironment(options), /fixture apply failure/)
    assert.equal(environmentState(f.home, 'web').phase, 'applying')
    const head = f.git(f.repository, 'rev-parse', 'HEAD')
    fail = false
    assert.equal((await synchronizeEnvironment(options)).state, 'succeeded')
    assert.equal(exports, 1)
    assert.equal(f.git(f.repository, 'rev-parse', 'HEAD'), head)
  } finally { f.cleanup() }
})

for (const kind of ['missing', 'non-ancestor', 'dirty']) test(`${kind} baseline or draft is preserved before export`, async () => {
  const f = fixture()
  try {
    if (kind === 'missing') f.state({ phase: 'ready', appliedCommit: 'f'.repeat(40) })
    if (kind === 'non-ancestor') {
      const tree = f.git(f.repository, 'rev-parse', 'HEAD^{tree}')
      const commit = f.git(f.repository, '-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit-tree', tree, '-m', 'unrelated root')
      f.state({ phase: 'ready', appliedCommit: commit })
    }
    if (kind === 'dirty') { f.put(f.repository, 'settings.yaml', 'draft\n'); f.put(f.repository, 'draft.txt', 'untracked draft\n') }
    const before = f.git(f.repository, 'status', '--porcelain'), head = f.git(f.repository, 'rev-parse', 'HEAD')
    await assert.rejects(synchronizeEnvironment({ ...f.options, exportSnapshot: async () => assert.fail('export must not run'), applySnapshot: async () => assert.fail('apply must not run') }), kind === 'missing' ? /unavailable/ : kind === 'non-ancestor' ? /not an ancestor/ : /未归入同步/)
    assert.equal(f.git(f.repository, 'status', '--porcelain'), before)
    assert.equal(f.git(f.repository, 'rev-parse', 'HEAD'), head)
    assert.equal(environmentState(f.home, 'web').phase, 'ready')
  } finally { f.cleanup() }
})

for (const change of ['staged draft', 'new HEAD']) test(`export preserves a concurrent ${change} and resumes its saved snapshot`, async () => {
  const f = fixture()
  try {
    f.put(f.publisher, 'settings.yaml', 'theme: remote\n')
    f.publish()
    let exports = 0, applies = 0
    const options = { ...f.options,
      exportSnapshot: async directory => {
        exports++
        f.put(directory, 'AGENTS.md', 'local exported edit\n')
        f.put(f.repository, 'profiles/web/cordis.patch.yml', 'external draft\n')
        if (change === 'staged draft') f.git(f.repository, 'add', 'profiles/web/cordis.patch.yml')
        else f.commit(f.repository, 'external legitimate publisher')
      },
      applySnapshot: async () => { applies++ },
    }
    await assert.rejects(synchronizeEnvironment(options), /changed during synchronization/)
    const pending = environmentState(f.home, 'web')
    assert.equal(pending.phase, 'exporting')
    assert.equal(pending.appliedCommit, f.applied)
    assert.match(pending.exportCommit, /^[a-f0-9]{40}$/)
    assert.equal(readFileSync(join(f.repository, 'profiles/web/cordis.patch.yml'), 'utf8'), 'external draft\n')
    assert.equal(applies, 0)
    if (change === 'staged draft') f.commit(f.repository, 'retain external draft')
    assert.equal((await synchronizeEnvironment(options)).state, 'succeeded')
    assert.equal(exports, 1)
    assert.equal(applies, 1)
    assert.equal(readFileSync(join(f.repository, 'AGENTS.md'), 'utf8'), 'local exported edit\n')
  } finally { f.cleanup() }
})

test('a concurrent commit during apply cannot falsely advance the applied baseline', async () => {
  const f = fixture()
  try {
    f.put(f.publisher, 'settings.yaml', 'theme: remote\n')
    f.publish()
    let change = true
    const options = { ...f.options,
      exportSnapshot: async directory => f.put(directory, 'AGENTS.md', 'local edit\n'),
      applySnapshot: async () => { if (change) { f.put(f.repository, 'profiles/web/cordis.patch.yml', 'concurrent apply draft\n'); f.commit(f.repository, 'concurrent apply publisher') } },
    }
    await assert.rejects(synchronizeEnvironment(options), /changed during synchronization/)
    assert.equal(environmentState(f.home, 'web').phase, 'applying')
    assert.equal(environmentState(f.home, 'web').appliedCommit, f.applied)
    change = false
    assert.equal((await synchronizeEnvironment(options)).state, 'succeeded')
    assert.equal(environmentState(f.home, 'web').appliedCommit, f.git(f.repository, 'rev-parse', 'HEAD'))
  } finally { f.cleanup() }
})

test('normal publish owner exports the applied snapshot and applies an already-pulled remote setting', async () => {
  const f = fixture()
  try {
    const { publishPrivateEnvironmentRepository } = await import('../lib/private-plugin-manager.js')
    f.put(f.home, 'profiles/web/package.json', JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
    f.put(f.home, 'settings.yaml', 'fixture-theme:\n  selected: blue\n')
    f.put(f.home, 'private-sync.key', 'synthetic-fixture-key-only')
    f.state({ phase: 'new', appliedCommit: null })
    const config = { dataRemoteUrl: join(f.root, 'remote.git'), dataLocalPath: f.repository }
    const options = { dshHome: f.home, profile: 'web' }
    assert.equal((await publishPrivateEnvironmentRepository(config, options)).operation.state, 'succeeded')
    const baseline = environmentState(f.home, 'web').appliedCommit
    f.git(f.publisher, 'pull', '--ff-only')
    f.put(f.publisher, 'settings.yaml', 'fixture-theme:\n  selected: remote\n')
    f.publish()
    assert.notEqual(f.git(f.repository, 'rev-parse', 'HEAD'), baseline)
    assert.equal(readFileSync(join(f.home, 'settings.yaml'), 'utf8'), 'fixture-theme:\n  selected: blue\n')
    assert.equal((await publishPrivateEnvironmentRepository(config, options)).operation.state, 'succeeded')
    assert.equal(readFileSync(join(f.home, 'settings.yaml'), 'utf8'), 'fixture-theme:\n  selected: remote\n')
    assert.equal(f.git(f.repository, 'status', '--porcelain'), '')
  } finally { f.cleanup() }
})
