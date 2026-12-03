import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { test, expect, closeElectronApp } from '../../../playwright';
import { switchWorkspace } from '../../../pages';
import { waitForReadyPage } from '../../../utils';
import { buildGitChangesLocators, openGitChanges } from '../../../pages/collection/git-changes';

const fixture = path.join(__dirname, '../../workspace/git-backed-collections/fixtures/workspace-with-collection');
const initUserDataPath = path.join(__dirname, '../../workspace/git-backed-collections/init-user-data');

test('stages selected files, commits, and pushes from an empty collection', async ({ launchElectronApp, createTmpDir }) => {
  const workspace = await createTmpDir('git-changes');
  await fs.promises.cp(fixture, workspace, { recursive: true });
  const remote = path.join(await createTmpDir('git-remote'), 'remote.git');
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(workspace, 'init', '-b', 'main');
  git(workspace, 'config', 'user.name', 'Test User');
  git(workspace, 'config', 'user.email', 'test@example.com');
  git(workspace, 'add', '.');
  git(workspace, 'commit', '-m', 'Fixture');
  git(workspace, 'init', '--bare', remote);
  git(workspace, 'remote', 'add', 'origin', remote);
  fs.writeFileSync(path.join(workspace, 'selected.txt'), 'selected');
  fs.writeFileSync(path.join(workspace, 'unrelated.txt'), 'unrelated');

  const app = await launchElectronApp({ initUserDataPath, templateVars: { workspacePath: workspace } });
  try {
    const page = await waitForReadyPage(app);
    await switchWorkspace(page, 'Fixture WS');
    await openGitChanges(page, 'SampleColl');
    const ui = buildGitChangesLocators(page);
    await expect(ui.dialog()).toBeVisible();
    await expect(ui.dialog()).toContainText(workspace);
    await ui.file('selected.txt').check();
    await ui.button('Stage selected').click();
    await expect(ui.dialog().getByText('Added selected.txt')).toBeVisible();
    await ui.message().fill('Commit from Bruno');
    await ui.button('Commit').click();
    await expect(ui.notice()).toContainText('Created commit');
    await expect(ui.destination()).toContainText('origin / refs/heads/main');
    await ui.button('Push').click();
    await expect(ui.notice()).toContainText('Push completed');
    const head = git(workspace, 'rev-parse', 'HEAD');
    expect(git(remote, 'rev-parse', 'refs/heads/main')).toBe(head);
    expect(git(workspace, 'show', '--format=', '--name-only', 'HEAD')).toBe('selected.txt');
    expect(fs.readFileSync(path.join(workspace, 'unrelated.txt'), 'utf8')).toBe('unrelated');
  } finally {
    await closeElectronApp(app);
  }
});
