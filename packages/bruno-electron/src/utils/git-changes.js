const simpleGit = require('simple-git');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { commitChanges } = require('./git');

const locks = new Map();
const gitFor = (dir) => simpleGit({ baseDir: dir, config: ['core.longpaths=true'] });
const optional = async (fn) => {
  try {
    return (await fn()).trim();
  } catch (_) {
    return '';
  }
};
const rootFor = async (collectionPath) => fs.promises.realpath((await gitFor(collectionPath).raw(['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, ''));
const serialize = async (root, fn) => {
  const previous = locks.get(root) || Promise.resolve();
  const next = previous.catch(() => {}).then(fn);
  locks.set(root, next);
  try {
    return await next;
  } finally {
    if (locks.get(root) === next) locks.delete(root);
  }
};

const parseStatus = (output) => {
  const entries = output.split('\0');
  const rows = [];
  for (let i = 0; i < entries.length && entries[i]; i++) {
    const entry = entries[i];
    const index = entry[0];
    const worktree = entry[1];
    const file = entry.slice(3);
    const original = /[RC]/.test(index + worktree) ? entries[++i] : null;
    rows.push({ path: file, original, index, worktree });
  }
  return rows;
};

const operationReason = async (git, rows, root) => {
  if (rows.some((row) => row.index === 'U' || row.worktree === 'U' || ['AA', 'DD'].includes(row.index + row.worktree))) {
    return 'Resolve conflicts before committing.';
  }
  const markers = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_LOG'];
  const args = markers.flatMap((marker) => ['--git-path', marker]);
  const markerPaths = (await git.raw(['rev-parse', ...args])).trimEnd().split('\n');
  if (markerPaths.some((markerPath) => fs.existsSync(path.resolve(root, markerPath)))) return 'Finish the active Git operation before committing.';
  return null;
};

const snapshot = async (root) => {
  const git = gitFor(root);
  const rows = parseStatus(await git.raw(['status', '--porcelain=v1', '-z', '--untracked-files=all']));
  const branchRef = await optional(() => git.raw(['symbolic-ref', '--quiet', 'HEAD']));
  const branch = branchRef.startsWith('refs/heads/') ? branchRef.slice(11) : '';
  const head = await optional(() => git.raw(['rev-parse', '--verify', 'HEAD']));
  const index = await git.raw(['ls-files', '--stage', '-z']);
  const review = { branch, head, index: crypto.createHash('sha256').update(index).digest('hex') };
  const remotes = (await git.raw(['remote'])).trim().split('\n').filter(Boolean);
  const configuredRemote = branch && await optional(() => git.raw(['config', '--get', 'branch.' + branch + '.remote']));
  const configuredMerge = branch && await optional(() => git.raw(['config', '--get', 'branch.' + branch + '.merge']));
  let destination = null;
  let pushReason = null;
  if (!branch) pushReason = 'Push requires a checked-out branch.';
  else if (!head) pushReason = 'Create a commit before pushing.';
  else if (configuredRemote || configuredMerge) {
    if (configuredRemote && configuredRemote !== '.' && remotes.includes(configuredRemote) && configuredMerge.startsWith('refs/heads/')) {
      destination = { remote: configuredRemote, ref: configuredMerge, branch, setUpstream: false };
    } else pushReason = 'The configured upstream is not a pushable remote branch.';
  } else {
    const remote = remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : null;
    if (remote) destination = { remote, ref: 'refs/heads/' + branch, branch, setUpstream: true };
    else pushReason = remotes.length ? 'Choose an upstream in Git before pushing.' : 'Configure a Git remote before pushing.';
  }
  const staged = rows.filter((row) => row.index !== ' ' && row.index !== '?');
  const unstaged = rows.filter((row) => row.worktree !== ' ' || row.index === '?');
  const operation = await operationReason(git, rows, root);
  return { root, branch: branch || null, head: head || null, staged, unstaged, destination, pushReason, commitReason: operation || (!staged.length ? 'Stage changes before committing.' : null), review };
};

const getChanges = async (collectionPath) => snapshot(await rootFor(collectionPath));
const stage = async (collectionPath, paths) => {
  const root = await rootFor(collectionPath);
  return serialize(root, async () => {
    if (!Array.isArray(paths) || !paths.length || paths.some((p) => typeof p !== 'string')) throw new Error('Select changes to stage.');
    const state = await snapshot(root);
    const selected = paths.map((p) => state.unstaged.find((row) => row.path === p));
    if (selected.some((row) => !row)) throw new Error('Changes have changed. Refresh and select them again.');
    const files = [...new Set(selected.flatMap((row) => [row.path, /[RC]/.test(row.worktree) ? row.original : null].filter(Boolean)))];
    await gitFor(root).raw(['--literal-pathspecs', 'add', '-A', '--', ...files]);
    return snapshot(root);
  });
};
const commit = async (collectionPath, message, review) => {
  const root = await rootFor(collectionPath);
  return serialize(root, async () => {
    if (typeof message !== 'string' || !message.trim()) throw new Error('Enter a commit message.');
    const state = await snapshot(root);
    if (!review || ['branch', 'head', 'index'].some((key) => review[key] !== state.review[key])) throw new Error('The Git index or branch changed. Refresh and review staged changes.');
    if (state.commitReason) throw new Error(state.commitReason);
    const result = await commitChanges(root, message);
    return { commit: result.commit };
  });
};
const push = async (collectionPath, destination) => {
  const root = await rootFor(collectionPath);
  return serialize(root, async () => {
    const state = await snapshot(root);
    if (!state.destination) throw new Error(state.pushReason);
    if (!destination || ['remote', 'ref', 'branch', 'setUpstream'].some((key) => destination[key] !== state.destination[key])) throw new Error('The push destination changed. Refresh and review it.');
    const git = gitFor(root).env({ ...process.env, GIT_TERMINAL_PROMPT: '0' });
    const mirror = await optional(() => git.raw(['config', '--bool', '--get', 'remote.' + state.destination.remote + '.mirror']));
    if (mirror === 'true') throw new Error('Mirror remotes cannot be used for this push.');
    const args = ['-c', 'push.followTags=false', 'push', '--no-follow-tags'];
    if (destination.setUpstream) args.push('--set-upstream');
    args.push('--', destination.remote, 'refs/heads/' + destination.branch + ':' + destination.ref);
    await git.raw(args);
    return { pushed: true };
  });
};
module.exports = { getChanges, stage, commit, push, parseStatus };
