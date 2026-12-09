import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';

import { suggestCategories } from './category-suggestions';
import { insertRule, loadRules, resetState } from './transaction-rules';

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();

  await db.insertAccount({ id: 'acct', name: 'Checking' });
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'group' });
  await db.insertCategory({ id: 'fun', name: 'Fun', cat_group: 'group' });
  await db.insertPayee({ id: 'shop', name: 'Shop' });
  await db.insertPayee({ id: 'other', name: 'Other' });
});

async function insertHistory(payee: string, categories: string[]) {
  for (const [i, category] of categories.entries()) {
    await db.insertTransaction({
      id: `history-${payee}-${i}`,
      date: `2026-11-0${i + 1}`,
      account: 'acct',
      payee,
      category,
      amount: -1000,
    });
  }
}

async function insertUncategorized(id: string, payee: string) {
  await db.insertTransaction({
    id,
    date: '2026-12-01',
    account: 'acct',
    payee,
    amount: -2500,
    notes: 'original notes',
  });
}

describe('suggestCategories', () => {
  test("a rule's category wins over payee history", async () => {
    await insertHistory('shop', ['food', 'food', 'food']);
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'shop' }],
      actions: [{ op: 'set', field: 'category', value: 'fun' }],
    });
    await insertUncategorized('trans', 'shop');

    expect(await suggestCategories({ ids: ['trans'] })).toEqual([
      { id: 'trans', category: 'fun', source: 'rule' },
    ]);
  });

  test('strong payee history gives a payee suggestion', async () => {
    await insertHistory('shop', ['food', 'food', 'fun', 'food']);
    await insertUncategorized('trans', 'shop');

    expect(await suggestCategories({ ids: ['trans'] })).toEqual([
      { id: 'trans', category: 'food', source: 'payee' },
    ]);
  });

  test('weak payee history gives no suggestion', async () => {
    await insertHistory('shop', ['food', 'food', 'fun', 'fun']);
    await insertUncategorized('trans', 'shop');

    expect(await suggestCategories({ ids: ['trans'] })).toEqual([
      { id: 'trans', category: null, source: null },
    ]);
  });

  test('no rule and no payee history gives no suggestion', async () => {
    await insertHistory('other', ['food', 'food', 'food']);
    await insertUncategorized('trans', 'shop');

    expect(await suggestCategories({ ids: ['trans'] })).toEqual([
      { id: 'trans', category: null, source: null },
    ]);
  });

  test('rule actions other than the category are not applied or saved', async () => {
    await insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'shop' }],
      actions: [{ op: 'set', field: 'payee_name', value: 'Brand new payee' }],
    });
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'notes', value: 'original notes' }],
      actions: [
        { op: 'set', field: 'notes', value: 'changed by rule' },
        { op: 'set', field: 'category', value: 'fun' },
      ],
    });
    await insertUncategorized('trans', 'shop');
    const payeeCount = (await db.getPayees()).length;

    expect(await suggestCategories({ ids: ['trans'] })).toEqual([
      { id: 'trans', category: 'fun', source: 'rule' },
    ]);

    const saved = await db.getTransaction('trans');
    expect(saved).toMatchObject({
      payee: 'shop',
      category: null,
      notes: 'original notes',
    });
    expect(await db.getPayees()).toHaveLength(payeeCount);
  });

  test('returns suggestions in the order of the given ids', async () => {
    await insertHistory('shop', ['food', 'food', 'food']);
    await insertUncategorized('first', 'other');
    await insertUncategorized('second', 'shop');

    expect(await suggestCategories({ ids: ['second', 'first'] })).toEqual([
      { id: 'second', category: 'food', source: 'payee' },
      { id: 'first', category: null, source: null },
    ]);
  });
});
