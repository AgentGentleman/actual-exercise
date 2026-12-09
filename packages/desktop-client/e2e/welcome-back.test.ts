import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BudgetPage } from './page-models/budget-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { MobileBudgetPage } from './page-models/mobile-budget-page';
import { Navigation } from './page-models/navigation';
import { SettingsPage } from './page-models/settings-page';

const PREF_SUFFIX = '-welcomeBack.lastSeen';

function welcomeBackPanel(page: Page) {
  return page.getByRole('dialog', { name: 'Welcome back' });
}

// A local `YYYY-MM-DD` date, offset from today on the browser's clock
function localDay(page: Page, offsetDays: number) {
  return page.evaluate(offset => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }, offsetDays);
}

// Finds the pref by its suffix and writes it like `useLocalPref` does,
// which is how the QA tooling simulates time away
async function setLastSeen(page: Page, rawValue: string) {
  await page.evaluate(
    ([suffix, value]) => {
      const key = Object.keys(localStorage).find(k => k.endsWith(suffix));
      if (!key) throw new Error('welcomeBack.lastSeen pref not found');
      localStorage.setItem(key, value);
    },
    [PREF_SUFFIX, rawValue],
  );
}

function getLastSeen(page: Page) {
  return page.evaluate(suffix => {
    const key = Object.keys(localStorage).find(k => k.endsWith(suffix));
    return key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null;
  }, PREF_SUFFIX);
}

async function expectLastSeenIsToday(page: Page) {
  const today = await localDay(page, 0);
  await expect.poll(() => getLastSeen(page)).toBe(today);
}

async function reopenAfter(page: Page, rawLastSeen: string) {
  await setLastSeen(page, rawLastSeen);
  await page.reload();
  await new BudgetPage(page).waitFor();
}

function overspentRows(page: Page) {
  return welcomeBackPanel(page)
    .getByText('Overspent this month')
    .locator('..')
    .getByRole('button');
}

async function reopenAfterAWeek(page: Page) {
  await reopenAfter(page, JSON.stringify(await localDay(page, -7)));
  await expect(welcomeBackPanel(page)).toBeVisible();
}

test.describe('Welcome back', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
    // The first open of a budget records the visit without a panel
    await expectLastSeenIsToday(page);
    await expect(welcomeBackPanel(page)).toHaveCount(0);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  for (const daysAway of [7, 30]) {
    test(`shows after ${daysAway} days away`, async () => {
      await reopenAfter(page, JSON.stringify(await localDay(page, -daysAway)));

      await expect(welcomeBackPanel(page)).toBeVisible();
      await expectLastSeenIsToday(page);
    });
  }

  const noPanelCases: Array<[string, () => Promise<string>]> = [
    ['6 days away', async () => JSON.stringify(await localDay(page, -6))],
    [
      'opened earlier today',
      async () => JSON.stringify(await localDay(page, 0)),
    ],
    [
      'a date in the future',
      async () => JSON.stringify(await localDay(page, 1)),
    ],
    ['a malformed date', async () => JSON.stringify('not-a-date')],
    ['an impossible date', async () => JSON.stringify('2020-02-31')],
    ['a value that is not JSON', async () => 'garbage'],
  ];
  for (const [name, getValue] of noPanelCases) {
    test(`does not show for ${name}`, async () => {
      await reopenAfter(page, await getValue());

      await expectLastSeenIsToday(page);
      await expect(welcomeBackPanel(page)).toHaveCount(0);
    });
  }

  test('shows whatever page the budget opens to', async () => {
    await new Navigation(page).goToReportsPage();
    await setLastSeen(page, JSON.stringify(await localDay(page, -7)));
    await page.reload();

    await expect(welcomeBackPanel(page)).toBeVisible();
    await expect(page).toHaveURL(/\/reports/);
  });

  test('does not show on a narrow window but records the visit', async () => {
    await page.setViewportSize({ width: 350, height: 600 });
    await setLastSeen(page, JSON.stringify(await localDay(page, -7)));
    await page.reload();
    await new MobileBudgetPage(page).waitFor();

    await expectLastSeenIsToday(page);
    await expect(welcomeBackPanel(page)).toHaveCount(0);
  });

  test('does not show mid-session', async () => {
    await setLastSeen(page, JSON.stringify(await localDay(page, -7)));
    await new Navigation(page).goToReportsPage();
    await new Navigation(page).goToBudgetPage();

    await expect(welcomeBackPanel(page)).toHaveCount(0);
  });

  test('tracks the visit separately for each budget', async () => {
    const otherBudgetKey = `other-budget${PREF_SUFFIX}`;
    const otherLastSeen = JSON.stringify(await localDay(page, -30));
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
        welcomeBackPanel(page)
          .getByRole('button', { name: 'Dismiss', exact: true })
          .click(),
    ],
    [
      'X',
      () =>
        welcomeBackPanel(page)
          .getByRole('button', { name: 'Close', exact: true })
          .click(),
    ],
    ['Esc', () => page.keyboard.press('Escape')],
  ];
  for (const [name, close] of closeActions) {
    test(`${name} closes the panel and it stays closed on a same-day reload`, async () => {
      await reopenAfter(page, JSON.stringify(await localDay(page, -7)));
      await expect(welcomeBackPanel(page)).toBeVisible();

      await close();
      await expect(welcomeBackPanel(page)).toHaveCount(0);

      await page.reload();
      await new BudgetPage(page).waitFor();
      await expectLastSeenIsToday(page);
      await expect(welcomeBackPanel(page)).toHaveCount(0);
    });
  }
});

test.describe('Welcome back panel content', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    await page.goto('/');
  });

  test.afterEach(async () => {
    await page?.close();
  });

  const uncategorizedBadge = () =>
    page.getByText(/^\d+ uncategorized transactions?$/);

  async function badgeCount() {
    await expect(uncategorizedBadge()).toBeVisible();
    const text = (await uncategorizedBadge().textContent()) ?? '';
    return Number(text.match(/^\d+/)?.[0]);
  }

  function panelCount(count: number) {
    return welcomeBackPanel(page).getByText(
      new RegExp(`^${count} transactions? needs? a category$`),
    );
  }

  test('shows the same uncategorized count as the titlebar badge', async () => {
    await new ConfigurationPage(page).createTestFile();
    const accountPage = await navigation.goToAccountPage('Bank of America');
    // An on-budget transfer, which neither the badge nor the panel counts
    await accountPage.createSingleTransaction({
      payee: 'Ally Savings',
      notes: 'On-budget transfer',
      debit: '10.00',
    });
    await accountPage.createSingleTransaction({
      payee: 'Coffee Shop',
      notes: 'Needs a category',
      debit: '5.00',
    });
    await navigation.goToBudgetPage();

    await reopenAfterAWeek(page);

    const count = await badgeCount();
    expect(count).toBeGreaterThan(0);
    await expect(panelCount(count)).toBeVisible();
    await expect(
      welcomeBackPanel(page).getByRole('button', { name: 'Review' }),
    ).toBeVisible();
    await expect(
      welcomeBackPanel(page).getByText("You're all caught up"),
    ).toHaveCount(0);
  });

  test('updates the count live while the panel is open', async () => {
    await new ConfigurationPage(page).createTestFile();
    const accountPage = await navigation.goToAccountPage('Bank of America');
    await accountPage.createSingleTransaction({
      payee: 'Coffee Shop',
      notes: 'Deleted behind the panel',
      debit: '5.00',
    });
    await navigation.goToBudgetPage();
    await reopenAfterAWeek(page);
    const count = await badgeCount();
    await expect(panelCount(count)).toBeVisible();

    // Change the data behind the open panel
    await page.evaluate(async () => {
      const { data } = await window.$query(
        window
          .$q('transactions')
          .filter({ notes: 'Deleted behind the panel' })
          .select('id'),
      );
      await window.$send('transaction-delete', { id: data[0].id });
    });

    await expect(panelCount(count - 1)).toBeVisible();
    if (count - 1 > 0) {
      await expect(uncategorizedBadge()).toHaveText(
        new RegExp(`^${count - 1} uncategorized transactions?$`),
      );
    } else {
      // The badge hides itself at 0
      await expect(uncategorizedBadge()).toHaveCount(0);
    }
  });

  test('Review is hidden and the panel says all caught up when nothing needs a category', async () => {
    await new ConfigurationPage(page).startFresh();
    await reopenAfterAWeek(page);

    await expect(
      welcomeBackPanel(page).getByText("You're all caught up"),
    ).toBeVisible();
    await expect(
      welcomeBackPanel(page).getByRole('button', { name: 'Review' }),
    ).toHaveCount(0);
    await expect(uncategorizedBadge()).toHaveCount(0);
  });
});

test.describe('Welcome back overspent categories', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
    await expectLastSeenIsToday(page);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('lists the top 5, largest first, plus how many more', async () => {
    const budgetPage = new BudgetPage(page);
    // Clothing starts overspent by 60.00; push six more below zero
    // (new balance = old balance - old budget + new budget)
    const budgets: Array<[string, string]> = [
      ['Food', '-765'], // -10.00
      ['Restaurants', '-620'], // -20.00
      ['Entertainment', '-230'], // -30.00
      ['General', '-1040'], // -40.00
      ['Gift', '-200'], // -50.00
      ['Medical', '-270'], // -70.00
    ];
    for (const [category, amount] of budgets) {
      await budgetPage.setBudgetedAmount(category, amount);
    }

    await reopenAfterAWeek(page);

    await expect(overspentRows(page)).toHaveText([
      /Medical\s*70\.00/,
      /Clothing\s*60\.00/,
      /Gift\s*50\.00/,
      /General\s*40\.00/,
      /Entertainment\s*30\.00/,
    ]);
    await expect(welcomeBackPanel(page).getByText('+2 more')).toBeVisible();
  });

  test('clicking a category opens the budget at this month', async () => {
    const budgetPage = new BudgetPage(page);
    const thisMonth = await budgetPage.getSelectedMonth();
    await budgetPage.goToNextMonth();

    await reopenAfterAWeek(page);
    await overspentRows(page).filter({ hasText: 'Clothing' }).click();

    await expect(welcomeBackPanel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/budget$/);
    await expect(budgetPage.selectedMonthButton).toHaveAttribute(
      'data-month',
      thisMonth,
    );
  });

  test('works for a tracking budget', async () => {
    await new Navigation(page).goToSettingsPage();
    await new SettingsPage(page).useBudgetType('Tracking');
    await new Navigation(page).goToBudgetPage();

    await reopenAfterAWeek(page);

    // Tracking budgets start with nothing budgeted, so the amount over is
    // everything spent this month
    await expect(overspentRows(page)).toHaveText([
      /Clothing\s*90\.00/,
      /Food\s*45\.00/,
    ]);
  });
});

test.describe('Welcome back review', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).startFresh();
    await expectLastSeenIsToday(page);
    await seedReviewData(page);
    await reopenAfterAWeek(page);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  function reviewRows() {
    return welcomeBackPanel(page).getByTestId('welcome-back-review-row');
  }

  function reviewRow(payee: string) {
    return reviewRows().filter({ hasText: payee });
  }

  async function openReview() {
    await welcomeBackPanel(page)
      .getByRole('button', { name: 'Review' })
      .click();
    await expect(reviewRows().first()).toBeVisible();
  }

  test('lists every transaction that needs a category, newest first, with suggestions', async () => {
    await openReview();

    await expect(reviewRows()).toHaveText([
      /11\/04\/2026\s*Checking\s*Off-budget savings\s*-50\.00/,
      /11\/03\/2026\s*Checking\s*Mystery Shop\s*-30\.00/,
      /11\/02\/2026\s*Checking\s*Iron Gym\s*-40\.00\s*Rule/,
      /11\/01\/2026\s*Checking\s*Green Grocer\s*-20\.00\s*Payee history/,
    ]);

    const gym = reviewRow('Iron Gym');
    await expect(gym.getByLabel('Category')).toHaveValue('Fitness');
    await expect(gym.getByRole('checkbox')).toBeChecked();

    const grocer = reviewRow('Green Grocer');
    await expect(grocer.getByLabel('Category')).toHaveValue('Groceries');
    await expect(grocer.getByRole('checkbox')).toBeChecked();

    for (const payee of ['Mystery Shop', 'Off-budget savings']) {
      const row = reviewRow(payee);
      await expect(row.getByLabel('Category')).toHaveValue('');
      await expect(row.getByRole('checkbox')).not.toBeChecked();
    }
    await expect(
      welcomeBackPanel(page).getByText("2 couldn't be suggested"),
    ).toBeVisible();
  });

  test('lets the user change a category and untick or re-tick a row', async () => {
    await openReview();

    const mystery = reviewRow('Mystery Shop');
    await mystery.getByLabel('Category').fill('Groceries');
    await page.keyboard.press('Enter');
    await expect(mystery.getByLabel('Category')).toHaveValue('Groceries');
    await expect(mystery.getByRole('checkbox')).toBeChecked();

    const gym = reviewRow('Iron Gym').getByRole('checkbox');
    await gym.uncheck();
    await expect(gym).not.toBeChecked();
    await gym.check();
    await expect(gym).toBeChecked();
  });

  test('Back returns to the panel and nothing changes', async () => {
    const before = await snapshotData(page);
    await openReview();
    await welcomeBackPanel(page).getByRole('button', { name: 'Back' }).click();

    await expect(reviewRows()).toHaveCount(0);
    await expect(
      welcomeBackPanel(page).getByText(/^4 transactions need a category$/),
    ).toBeVisible();
    await expect(
      welcomeBackPanel(page).getByRole('button', { name: 'Dismiss' }),
    ).toBeVisible();
    expect(await snapshotData(page)).toEqual(before);
  });

  function categoryOf(payee: string) {
    return page.evaluate(async name => {
      const {
        data,
      }: { data: Array<{ 'category.name': string | null; notes: string }> } =
        await window.$query(
          window
            .$q('transactions')
            .filter({ 'payee.name': name, date: { $gte: '2026-11-01' } })
            .select(['category.name', 'notes']),
        );
      return data[0];
    }, payee);
  }

  async function pickCategory(payee: string, category: string) {
    await reviewRow(payee).getByLabel('Category').fill(category);
    await page.keyboard.press('Enter');
    await expect(reviewRow(payee).getByLabel('Category')).toHaveValue(category);
  }

  function acceptAll() {
    return welcomeBackPanel(page)
      .getByRole('button', { name: 'Accept all' })
      .click();
  }

  function notification(count: number) {
    return welcomeBackPanel(page)
      .getByTestId('welcome-back-accepted')
      .filter({ hasText: `Categorized ${count} transactions` });
  }

  test('Accept all applies only the ticked rows, with their current categories', async () => {
    await openReview();
    await pickCategory('Mystery Shop', 'Fitness');
    await reviewRow('Green Grocer').getByRole('checkbox').uncheck();

    await acceptAll();

    await expect(notification(2)).toBeVisible();
    await expect(
      welcomeBackPanel(page).getByText(/^2 transactions need a category$/),
    ).toBeVisible();
    await expect(
      page.getByText(/^2 uncategorized transactions$/),
    ).toBeVisible();
    expect(await categoryOf('Iron Gym')).toMatchObject({
      'category.name': 'Fitness',
      // Only the rule's category was used, not its other actions
      notes: null,
    });
    expect((await categoryOf('Mystery Shop'))['category.name']).toBe('Fitness');
    expect((await categoryOf('Green Grocer'))['category.name']).toBeNull();
  });

  for (const how of ['the notification', 'Ctrl+Z']) {
    test(`Accept all then Undo with ${how} reverts the whole batch`, async () => {
      await seedLearnableHistory(page);
      const before = await snapshotData(page);
      await openReview();
      await pickCategory('Mystery Shop', 'Fitness');
      await pickCategory('Off-budget savings', 'Groceries');

      await acceptAll();

      await expect(notification(5)).toBeVisible();
      await expect(
        welcomeBackPanel(page).getByText("You're all caught up"),
      ).toBeVisible();
      await expect(
        page.getByText(/^\d+ uncategorized transactions?$/),
      ).toHaveCount(0);
      // Corner Bakery's history now clearly points to Groceries, so a rule
      // is learned, like when categorizing by hand
      const after = await snapshotData(page);
      expect(after.rules.length).toBe(before.rules.length + 1);

      if (how === 'Ctrl+Z') {
        await page.keyboard.press('ControlOrMeta+z');
      } else {
        await notification(5).getByRole('button', { name: 'Undo' }).click();
      }

      await expect(
        welcomeBackPanel(page).getByText(/^5 transactions need a category$/),
      ).toBeVisible();
      await expect(
        page.getByText(/^5 uncategorized transactions$/),
      ).toBeVisible();
      await expect.poll(() => snapshotData(page)).toEqual(before);
      // The notice goes too, so it can never undo something else
      await expect(notification(5)).toHaveCount(0);
    });
  }
});

// One account, two categories, a payee with clear history, a payee with a
// rule (which also sets notes, to check nothing but the category is used),
// a payee with nothing to go on, and an off-budget transfer
async function seedReviewData(page: Page) {
  await page.evaluate(async () => {
    const send = window.$send;
    const account = await send('account-create', { name: 'Checking' });
    const savings = await send('account-create', {
      name: 'Off-budget savings',
      offBudget: true,
    });
    const group = await send('category-group-create', { name: 'Review' });
    const groceries = await send('category-create', {
      name: 'Groceries',
      groupId: group,
    });
    const fitness = await send('category-create', {
      name: 'Fitness',
      groupId: group,
    });
    const grocer = await send('payee-create', { name: 'Green Grocer' });
    const gym = await send('payee-create', { name: 'Iron Gym' });
    const mystery = await send('payee-create', { name: 'Mystery Shop' });
    const { data: transferPayees } = await window.$query(
      window.$q('payees').filter({ transfer_acct: savings }).select('id'),
    );

    await send('rule-add', {
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: gym }],
      actions: [
        { op: 'set', field: 'category', value: fitness },
        { op: 'set', field: 'notes', value: 'Set by rule' },
      ],
    });

    const transaction = (
      date: string,
      payee: string,
      amount: number,
      category?: string,
    ) => ({
      id: crypto.randomUUID(),
      account,
      date,
      payee,
      amount,
      category,
    });
    await send('transactions-batch-update', {
      added: [
        transaction('2026-10-01', grocer, -1000, groceries),
        transaction('2026-10-02', grocer, -1000, groceries),
        transaction('2026-10-03', grocer, -1000, groceries),
        transaction('2026-11-01', grocer, -2000),
        transaction('2026-11-02', gym, -4000),
        transaction('2026-11-03', mystery, -3000),
      ],
    });
    // A transfer to an off-budget account still needs a category
    await send('transactions-batch-update', {
      added: [transaction('2026-11-04', transferPayees[0].id, -5000)],
    });
  });
}

// Category learning only looks at transactions up to 180 days after
// "today", which Playwright pins to 2017-01-01, so this history sits there
async function seedLearnableHistory(page: Page) {
  await page.evaluate(async () => {
    const send = window.$send;
    const { data: accounts } = await window.$query(
      window.$q('accounts').filter({ name: 'Checking' }).select('id'),
    );
    const { data: categories } = await window.$query(
      window.$q('categories').filter({ name: 'Groceries' }).select('id'),
    );
    const bakery = await send('payee-create', { name: 'Corner Bakery' });
    const transaction = (date: string, category?: string) => ({
      id: crypto.randomUUID(),
      account: accounts[0].id,
      date,
      payee: bakery,
      amount: -500,
      category,
    });
    await send('transactions-batch-update', {
      added: [
        transaction('2016-12-01', categories[0].id),
        transaction('2016-12-02', categories[0].id),
        transaction('2016-12-03', categories[0].id),
        transaction('2016-12-04'),
      ],
    });
  });
}

function snapshotData(page: Page) {
  return page.evaluate(async () => {
    const query = (table: string) =>
      window.$query(window.$q(table).select('*')).then(({ data }) => data);
    return {
      transactions: await query('transactions'),
      payees: await query('payees'),
      rules: await window.$send('rules-get'),
    };
  });
}
