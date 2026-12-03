import { Page } from '../../playwright';
import { buildSidebarLocators } from '../sidebar/collection-tree';

export const buildGitChangesLocators = (page: Page) => {
  const dialog = () => page.getByRole('dialog').filter({ has: page.getByTestId('modal-title').getByText('Git Changes', { exact: true }) });
  return {
    dialog,
    file: (name: string) => dialog().getByLabel(new RegExp(name)),
    message: () => dialog().getByLabel('Commit message'),
    button: (name: string) => dialog().getByRole('button', { name, exact: true }),
    notice: () => dialog().getByRole('status'),
    destination: () => dialog().getByText(/Push destination:/)
  };
};

export const openGitChanges = async (page: Page, collection: string) => {
  const menu = buildSidebarLocators(page).rowMenu(collection, 'collection');
  await menu.trigger().click();
  await menu.item('git-changes').click();
};
