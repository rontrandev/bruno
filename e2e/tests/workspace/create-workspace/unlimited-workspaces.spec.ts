import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { test, expect, closeElectronApp } from '../../../playwright';
import { createWorkspace, switchWorkspace, buildCommonLocators } from '../../../pages';
import { waitForReadyPage } from '../../../utils';

const initUserDataPath = path.join(__dirname, 'init-user-data');

test('creates multiple workspaces and restores them after restart', async ({ launchElectronApp, createTmpDir }) => {
  test.setTimeout(90000);
  const userDataPath = await createTmpDir('unlimited-workspaces-profile');
  const wsLocation = await createTmpDir('unlimited-workspaces-location');
  const workspaceNames = ['Workspace One', 'Workspace Two', 'Workspace Three'];

  const app = await launchElectronApp({ userDataPath, initUserDataPath, templateVars: { wsLocation } });
  const page = await waitForReadyPage(app);
  await expect(buildCommonLocators(page).titleBar.activeWorkspaceName()).toHaveText('My Workspace');

  for (const name of workspaceNames) {
    await createWorkspace(page, name);
  }

  await expect.poll(() => fs.readdirSync(wsLocation).filter((entry) =>
    entry !== 'default-workspace' && fs.existsSync(path.join(wsLocation, entry, 'workspace.yml'))
  ).length).toBe(3);
  const savedNames = fs.readdirSync(wsLocation)
    .filter((entry) => entry !== 'default-workspace' && fs.existsSync(path.join(wsLocation, entry, 'workspace.yml')))
    .map((entry) => {
      const config = yaml.load(fs.readFileSync(path.join(wsLocation, entry, 'workspace.yml'), 'utf8')) as { info: { name: string } };
      return config.info.name;
    });
  expect(savedNames.sort()).toEqual([...workspaceNames].sort());
  await closeElectronApp(app);

  const restartedApp = await launchElectronApp({ userDataPath });
  const restartedPage = await waitForReadyPage(restartedApp);
  await switchWorkspace(restartedPage, 'My Workspace');
  for (const name of workspaceNames) {
    await switchWorkspace(restartedPage, name);
    await expect(buildCommonLocators(restartedPage).titleBar.activeWorkspaceName()).toHaveText(name);
  }
  await closeElectronApp(restartedApp);
});
