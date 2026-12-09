import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BudgetPage } from './page-models/budget-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { MobileBudgetPage } from './page-models/mobile-budget-page';
import { Navigation } from './page-models/navigation';

const PREF_SUFFIX = '-welcomeBack.lastSeen';

test.describe('Welcome back', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
    // The first open of a budget records the visit without a panel
    await expectLastSeenIsToday();
    await expect(welcomeBackPanel()).toHaveCount(0);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  function welcomeBackPanel() {
    return page.getByRole('dialog', { name: 'Welcome back' });
  }

  // A local `YYYY-MM-DD` date, offset from today on the browser's clock
  function localDay(offsetDays: number) {
    return page.evaluate(offset => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }, offsetDays);
  }

  // Finds the pref by its suffix and writes it like `useLocalPref` does,
  // which is how the QA tooling simulates time away
  async function setLastSeen(rawValue: string) {
    await page.evaluate(
      ([suffix, value]) => {
        const key = Object.keys(localStorage).find(k => k.endsWith(suffix));
        if (!key) throw new Error('welcomeBack.lastSeen pref not found');
        localStorage.setItem(key, value);
      },
      [PREF_SUFFIX, rawValue],
    );
  }

  function getLastSeen() {
    return page.evaluate(suffix => {
      const key = Object.keys(localStorage).find(k => k.endsWith(suffix));
      return key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null;
    }, PREF_SUFFIX);
  }

  async function expectLastSeenIsToday() {
    const today = await localDay(0);
    await expect.poll(getLastSeen).toBe(today);
  }

  async function reopenAfter(rawLastSeen: string) {
    await setLastSeen(rawLastSeen);
    await page.reload();
    await new BudgetPage(page).waitFor();
  }

  for (const daysAway of [7, 30]) {
    test(`shows after ${daysAway} days away`, async () => {
      await reopenAfter(JSON.stringify(await localDay(-daysAway)));

      await expect(welcomeBackPanel()).toBeVisible();
      await expectLastSeenIsToday();
    });
  }

  const noPanelCases: Array<[string, () => Promise<string>]> = [
    ['6 days away', async () => JSON.stringify(await localDay(-6))],
    ['opened earlier today', async () => JSON.stringify(await localDay(0))],
    ['a date in the future', async () => JSON.stringify(await localDay(1))],
    ['a malformed date', async () => JSON.stringify('not-a-date')],
    ['an impossible date', async () => JSON.stringify('2020-02-31')],
    ['a value that is not JSON', async () => 'garbage'],
  ];
  for (const [name, getValue] of noPanelCases) {
    test(`does not show for ${name}`, async () => {
      await reopenAfter(await getValue());

      await expectLastSeenIsToday();
      await expect(welcomeBackPanel()).toHaveCount(0);
    });
  }

  test('shows whatever page the budget opens to', async () => {
    await new Navigation(page).goToReportsPage();
    await setLastSeen(JSON.stringify(await localDay(-7)));
    await page.reload();

    await expect(welcomeBackPanel()).toBeVisible();
    await expect(page).toHaveURL(/\/reports/);
  });

  test('does not show on a narrow window but records the visit', async () => {
    await page.setViewportSize({ width: 350, height: 600 });
    await setLastSeen(JSON.stringify(await localDay(-7)));
    await page.reload();
    await new MobileBudgetPage(page).waitFor();

    await expectLastSeenIsToday();
    await expect(welcomeBackPanel()).toHaveCount(0);
  });

  test('does not show mid-session', async () => {
    await setLastSeen(JSON.stringify(await localDay(-7)));
    await new Navigation(page).goToReportsPage();
    await new Navigation(page).goToBudgetPage();

    await expect(welcomeBackPanel()).toHaveCount(0);
  });

  test('tracks the visit separately for each budget', async () => {
    const otherBudgetKey = `other-budget${PREF_SUFFIX}`;
    const otherLastSeen = JSON.stringify(await localDay(-30));
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [otherBudgetKey, otherLastSeen],
    );

    await page.reload();
    await new BudgetPage(page).waitFor();

    expect(
      await page.evaluate(key => localStorage.getItem(key), otherBudgetKey),
    ).toBe(otherLastSeen);
  });

  const closeActions: Array<[string, () => Promise<void>]> = [
    [
      'Dismiss',
      () =>
        welcomeBackPanel()
          .getByRole('button', { name: 'Dismiss', exact: true })
          .click(),
    ],
    [
      'X',
      () =>
        welcomeBackPanel()
          .getByRole('button', { name: 'Close', exact: true })
          .click(),
    ],
    ['Esc', () => page.keyboard.press('Escape')],
  ];
  for (const [name, close] of closeActions) {
    test(`${name} closes the panel and it stays closed on a same-day reload`, async () => {
      await reopenAfter(JSON.stringify(await localDay(-7)));
      await expect(welcomeBackPanel()).toBeVisible();

      await close();
      await expect(welcomeBackPanel()).toHaveCount(0);

      await page.reload();
      await new BudgetPage(page).waitFor();
      await expectLastSeenIsToday();
      await expect(welcomeBackPanel()).toHaveCount(0);
    });
  }
});
