const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const changes = require('./git-changes');

describe('Git changes', () => {
  jest.setTimeout(30000);
  let dir;
  let repo;
  let remote;
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (name, content) => fs.writeFileSync(path.join(repo, name), content);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bruno-git-changes-'));
    repo = path.join(dir, 'repo');
    remote = path.join(dir, 'remote.git');
    fs.mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.name', 'Test User');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(dir, 'init', '--bare', remote);
    git(repo, 'remote', 'add', 'origin', remote);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('stages literal selected files, commits an unborn branch, and pushes only the branch', async () => {
    write('[ab]', 'selected');
    write('a', 'must remain unstaged');
    write('other', 'unstaged');
    let state = await changes.getChanges(repo);
    state = await changes.stage(repo, ['[ab]']);
    expect(state.staged.map((row) => row.path)).toEqual(['[ab]']);
    const result = await changes.commit(repo, 'First commit', state.review);
    expect(git(repo, 'show', '--format=', '--name-only', 'HEAD')).toBe('[ab]');
    expect(fs.readFileSync(path.join(repo, 'other'), 'utf8')).toBe('unstaged');
    state = await changes.getChanges(repo);
    await changes.push(repo, state.destination);
    expect(git(remote, 'rev-parse', 'refs/heads/main')).toBe(result.commit);
    expect(git(repo, 'config', '--get', 'branch.main.remote')).toBe('origin');
  });

  it('uses the configured upstream ref and rejects stale requests', async () => {
    write('one', 'one');
    let state = await changes.stage(repo, ['one']);
    await changes.commit(repo, 'First', state.review);
    git(repo, 'remote', 'rename', 'origin', 'other');
    git(repo, 'config', 'branch.main.remote', 'other');
    git(repo, 'config', 'branch.main.merge', 'refs/heads/different');
    state = await changes.getChanges(repo);
    await changes.push(repo, state.destination);
    expect(git(remote, 'rev-parse', 'refs/heads/different')).toBe(git(repo, 'rev-parse', 'HEAD'));
    write('one', 'two');
    await expect(changes.stage(repo, ['missing'])).rejects.toThrow('Refresh');
    const oldReview = state.review;
    state = await changes.stage(repo, ['one']);
    await expect(changes.commit(repo, 'stale', oldReview)).rejects.toThrow('changed');
    await expect(changes.push(repo, { ...state.destination, ref: 'refs/heads/wrong' })).rejects.toThrow('changed');
  });

  it('stages worktree edits to a staged rename without losing the rename', async () => {
    write('old', 'before');
    let state = await changes.stage(repo, ['old']);
    await changes.commit(repo, 'First', state.review);
    git(repo, 'mv', 'old', 'new');
    write('new', 'after');
    state = await changes.getChanges(repo);
    expect(state.unstaged.map((row) => row.path)).toContain('new');
    state = await changes.stage(repo, ['new']);
    await changes.commit(repo, 'Rename and edit', state.review);
    expect(git(repo, 'show', 'HEAD:new')).toBe('after');
    expect(fs.existsSync(path.join(repo, 'old'))).toBe(false);
  });

  it('rejects active operations and mirror push configuration', async () => {
    write('one', 'one');
    let state = await changes.stage(repo, ['one']);
    fs.writeFileSync(path.join(repo, '.git', 'MERGE_HEAD'), 'fake');
    state = await changes.getChanges(repo);
    await expect(changes.commit(repo, 'Commit', state.review)).rejects.toThrow('active Git operation');
    fs.unlinkSync(path.join(repo, '.git', 'MERGE_HEAD'));
    state = await changes.getChanges(repo);
    await changes.commit(repo, 'Commit', state.review);
    git(repo, 'config', 'remote.origin.mirror', 'true');
    state = await changes.getChanges(repo);
    await expect(changes.push(repo, state.destination)).rejects.toThrow('Mirror');
  });

  it('preserves a local commit when a non-fast-forward push is rejected', async () => {
    write('one', 'one');
    let state = await changes.stage(repo, ['one']);
    await changes.commit(repo, 'First', state.review);
    state = await changes.getChanges(repo);
    await changes.push(repo, state.destination);
    const clone = path.join(dir, 'clone');
    git(dir, 'clone', '-b', 'main', remote, clone);
    git(clone, 'config', 'user.name', 'Other');
    git(clone, 'config', 'user.email', 'other@example.com');
    fs.writeFileSync(path.join(clone, 'other'), 'other');
    git(clone, 'add', 'other');
    git(clone, 'commit', '-m', 'Remote');
    git(clone, 'push');
    write('one', 'local');
    state = await changes.stage(repo, ['one']);
    const result = await changes.commit(repo, 'Local', state.review);
    state = await changes.getChanges(repo);
    await expect(changes.push(repo, state.destination)).rejects.toThrow();
    expect(git(repo, 'rev-parse', 'HEAD')).toBe(result.commit);
    expect(git(remote, 'rev-parse', 'refs/heads/main')).not.toBe(result.commit);
  });
});
