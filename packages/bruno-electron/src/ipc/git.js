const { ipcMain } = require('electron');
const {
  cloneGitRepository,
  getCollectionGitRepoUrl,
  listBranchesForRemoteUrl,
  listSshPrivateKeys
} = require('../utils/git');
const { createDirectory, removeDirectory, isValidCollectionDirectory } = require('../utils/filesystem');
const gitChanges = require('../utils/git-changes');

const getCollectionGitRemoteUrl = async (collectionPath) => {
  try {
    const url = await getCollectionGitRepoUrl(collectionPath);
    return url || null;
  } catch (error) {
    return null;
  }
};

const handleListRemoteBranches = async (event, { url }) => {
  const repositoryUrl = typeof url === 'string' ? url.trim() : '';
  if (!repositoryUrl) {
    throw new Error('Repository URL is required');
  }
  // git reads a dash-leading url as a command option, not a repository
  if (repositoryUrl.startsWith('-')) {
    throw new Error('Repository URL is not valid');
  }

  return listBranchesForRemoteUrl({ url: repositoryUrl });
};

const registerGitIpc = (mainWindow, collectionWatcher, isScratchCollectionPath) => {
  ipcMain.handle('renderer:clone-git-repository', async (event, { url, path, processUid, branch, sshKeyName }) => {
    let directoryCreated = false;
    try {
      await createDirectory(path);
      directoryCreated = true;
      await cloneGitRepository(mainWindow, { url, path, processUid, branch, sshKeyName });
      return 'Repository cloned successfully';
    } catch (error) {
      if (directoryCreated) {
        await removeDirectory(path);
      }
      return Promise.reject(error);
    }
  });

  ipcMain.handle('renderer:get-collection-git-remote-url', (event, collectionPath) =>
    getCollectionGitRemoteUrl(collectionPath)
  );

  ipcMain.handle('renderer:list-remote-branches-for-url', handleListRemoteBranches);

  ipcMain.handle('renderer:list-ssh-keys', () => listSshPrivateKeys());

  const authorize = (event, request) => {
    if (event.sender !== mainWindow.webContents || !request || typeof request.collectionPath !== 'string'
      || !collectionWatcher.getAllWatcherPaths().includes(request.collectionPath)
      || Object.values(collectionWatcher.tempDirectoryMap).includes(request.collectionPath)
      || isScratchCollectionPath(request.collectionPath)
      || !isValidCollectionDirectory(request.collectionPath)) {
      throw new Error('A loaded local collection is required.');
    }
  };
  const safe = (operation) => async (event, request) => {
    try {
      authorize(event, request);
      return await operation(request);
    } catch (error) {
      const message = String(error.message || error)
        .replace(/(https?:\/\/)[^\s/@]+@/gi, '$1[redacted]@')
        .replace(/(https?:\/\/[^\s?]+)\?[^\s]+/gi, '$1?[redacted]');
      throw new Error(message);
    }
  };
  ipcMain.handle('renderer:get-git-changes', safe(({ collectionPath }) => gitChanges.getChanges(collectionPath)));
  ipcMain.handle('renderer:stage-git-changes', safe(({ collectionPath, paths }) => gitChanges.stage(collectionPath, paths)));
  ipcMain.handle('renderer:commit-git-changes', safe(({ collectionPath, message, review }) => gitChanges.commit(collectionPath, message, review)));
  ipcMain.handle('renderer:push-git-changes', safe(({ collectionPath, destination }) => gitChanges.push(collectionPath, destination)));
};

module.exports = registerGitIpc;
module.exports.getCollectionGitRemoteUrl = getCollectionGitRemoteUrl;
module.exports.handleListRemoteBranches = handleListRemoteBranches;
