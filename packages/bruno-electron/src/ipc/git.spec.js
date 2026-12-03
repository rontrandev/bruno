jest.mock('electron', () => ({ ipcMain: { handle: jest.fn() } }));
jest.mock('../utils/git', () => ({
  cloneGitRepository: jest.fn(),
  getCollectionGitRepoUrl: jest.fn(),
  listBranchesForRemoteUrl: jest.fn()
}));
jest.mock('../utils/filesystem', () => ({
  createDirectory: jest.fn(),
  removeDirectory: jest.fn(),
  isValidCollectionDirectory: jest.fn()
}));

const { getCollectionGitRepoUrl, listBranchesForRemoteUrl } = require('../utils/git');
const { getCollectionGitRemoteUrl, handleListRemoteBranches } = require('./git');

describe('getCollectionGitRemoteUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the origin url for the collection path', async () => {
    getCollectionGitRepoUrl.mockResolvedValue('https://github.com/org/repo.git');

    expect(await getCollectionGitRemoteUrl('/tmp/repo/collection')).toBe('https://github.com/org/repo.git');
    expect(getCollectionGitRepoUrl).toHaveBeenCalledWith('/tmp/repo/collection');
  });

  it('maps an empty remote url to null', async () => {
    getCollectionGitRepoUrl.mockResolvedValue('');

    expect(await getCollectionGitRemoteUrl('/tmp/repo')).toBeNull();
  });

  it('returns null when the collection is not a git repo (lookup throws)', async () => {
    getCollectionGitRepoUrl.mockRejectedValue(new Error('not a git repository'));

    expect(await getCollectionGitRemoteUrl('/tmp/not-a-repo')).toBeNull();
  });
});

describe('handleListRemoteBranches', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the branch listing for the url', async () => {
    listBranchesForRemoteUrl.mockResolvedValue({ branches: ['main', 'develop'], defaultBranch: 'main' });

    expect(await handleListRemoteBranches({}, { url: '  https://github.com/org/repo.git  ' })).toEqual({
      branches: ['main', 'develop'],
      defaultBranch: 'main'
    });
    expect(listBranchesForRemoteUrl).toHaveBeenCalledWith({ url: 'https://github.com/org/repo.git' });
  });

  it('rejects a missing url', async () => {
    await expect(handleListRemoteBranches({}, { url: '   ' })).rejects.toThrow('Repository URL is required');
    expect(listBranchesForRemoteUrl).not.toHaveBeenCalled();
  });

  it('rejects a url that git would read as a command option', async () => {
    await expect(handleListRemoteBranches({}, { url: '--upload-pack=touch /tmp/pwned' }))
      .rejects.toThrow('Repository URL is not valid');
    expect(listBranchesForRemoteUrl).not.toHaveBeenCalled();
  });
});

describe('Git changes IPC authorization', () => {
  const { ipcMain } = require('electron');
  const { isValidCollectionDirectory } = require('../utils/filesystem');
  const gitChanges = require('../utils/git-changes');
  const registerGitIpc = require('./git');
  const sender = {};
  const collectionPath = '/collections/persistent';
  let handlers;
  let watcher;

  beforeEach(() => {
    jest.clearAllMocks();
    watcher = { getAllWatcherPaths: () => [collectionPath, '/transient'], tempDirectoryMap: { [collectionPath]: '/transient' } };
    isValidCollectionDirectory.mockReturnValue(true);
    registerGitIpc({ webContents: sender }, watcher, (p) => p === '/scratch');
    handlers = Object.fromEntries(ipcMain.handle.mock.calls);
  });

  it.each(['get-git-changes', 'stage-git-changes', 'commit-git-changes', 'push-git-changes'])(
    'rejects untrusted windows and paths for %s',
    async (channel) => {
      const handler = handlers['renderer:' + channel];
      await expect(handler({ sender: {} }, { collectionPath })).rejects.toThrow('loaded local collection');
      await expect(handler({ sender }, { collectionPath: '/other' })).rejects.toThrow('loaded local collection');
      await expect(handler({ sender }, { collectionPath: '/transient' })).rejects.toThrow('loaded local collection');
      watcher.getAllWatcherPaths = () => ['/scratch'];
      await expect(handler({ sender }, { collectionPath: '/scratch' })).rejects.toThrow('loaded local collection');
      watcher.getAllWatcherPaths = () => [collectionPath];
      isValidCollectionDirectory.mockReturnValue(false);
      await expect(handler({ sender }, { collectionPath })).rejects.toThrow('loaded local collection');
    }
  );

  it('uses the exact loaded collection path and redacts credentials from errors', async () => {
    jest.spyOn(gitChanges, 'getChanges').mockRejectedValueOnce(new Error('fatal https://user:secret@example.com/repo?token=secret'));
    await expect(handlers['renderer:get-git-changes']({ sender }, { collectionPath }))
      .rejects.toThrow('https://[redacted]@example.com/repo?[redacted]');
    expect(gitChanges.getChanges).toHaveBeenCalledWith(collectionPath);
  });
});
