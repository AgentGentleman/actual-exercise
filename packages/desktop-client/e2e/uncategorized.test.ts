import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

test.describe('Uncategorized transactions', () => {
  let page: Page;
  let navigation: Navigation;
  let configurationPage: ConfigurationPage;
  let uncategorizedBadge: Locator;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    configurationPage = new ConfigurationPage(page);
    uncategorizedBadge = page.getByText(/^\d+ uncategorized transactions?$/);

    await page.goto('/');
    await configurationPage.startFresh();

    for (const account of [
      { name: 'Savings', offBudget: false },
      { name: 'Brokerage', offBudget: true },
      { name: 'Checking', offBudget: false },
    ]) {
      // The account form clashes with an open account page's name field
      await navigation.goToBudgetPage();
      await navigation.createAccount({ ...account, balance: 0 });
    }
  });

  test.afterEach(async () => {
    await page?.close();
  });

  async function expectBadgeToMatchView(count: number) {
    await expect(uncategorizedBadge).toHaveText(
      new RegExp(`^${count} uncategorized transactions?$`),
    );

    await uncategorizedBadge.click();
    const uncategorizedView = new AccountPage(page);
    await expect(uncategorizedView.accountName).toHaveText('Uncategorized');
    // Split parents and their categorized children are shown greyed out as
    // context, so count only the rows asking to be categorized.
    const rowsNeedingCategory = uncategorizedView.transactionTableRow.filter({
      has: page.getByTestId('category').getByText('Categorize', {
        exact: true,
      }),
    });
    await expect(rowsNeedingCategory).toHaveCount(count);
  }

  test('leaves on-budget transfers out of the count and matches the view', async () => {
    const checking = await navigation.goToAccountPage('Checking');
    await checking.createSingleTransaction({
      payee: 'Savings',
      notes: 'On-budget transfer',
      debit: '10.00',
    });
    await checking.createSingleTransaction({
      payee: 'Coffee Shop',
      notes: 'Needs a category',
      debit: '5.00',
    });

    await expectBadgeToMatchView(1);
  });

  test('counts a transfer to an off-budget account', async () => {
    const checking = await navigation.goToAccountPage('Checking');
    await checking.createSingleTransaction({
      payee: 'Savings',
      notes: 'On-budget transfer',
      debit: '10.00',
    });
    await checking.createSingleTransaction({
      payee: 'Brokerage',
      notes: 'Off-budget transfer',
      debit: '20.00',
    });

    await expectBadgeToMatchView(1);
  });

  test('counts each uncategorized split child but never the split parent', async () => {
    const checking = await navigation.goToAccountPage('Checking');
    await checking.createSplitTransaction([
      { payee: 'Grocer', notes: 'Split parent', debit: '30.00' },
      { category: 'Food', debit: '10.00' },
      { notes: 'First child', debit: '12.00' },
      { notes: 'Second child', debit: '8.00' },
    ]);

    await expectBadgeToMatchView(2);
  });
});
