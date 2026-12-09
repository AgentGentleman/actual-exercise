import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { toDateRepr } from '#server/models';
import { addDays, currentDay, subDays } from '#shared/months';
import { q } from '#shared/query';
import { partitionByField } from '#shared/util';
import type { CategoryEntity, TransactionEntity } from '#types/models';

import { getProbableCategory, runRules } from './transaction-rules';

export type CategorySuggestion = {
  id: TransactionEntity['id'];
  category: CategoryEntity['id'] | null;
  source: 'rule' | 'payee' | null;
};

// The same history window and size category learning looks at
const HISTORY_DAYS = 180;
const HISTORY_SIZE = 5;

/**
 * Suggests a category for each transaction, without changing any data.
 *
 * A category set by the rules wins. Otherwise the payee's recent history is
 * scored the same way category learning scores it. Anything else a rule
 * would do (rename the payee, change notes, ...) is ignored.
 */
export async function suggestCategories({
  ids,
}: {
  ids: Array<TransactionEntity['id']>;
}): Promise<CategorySuggestion[]> {
  if (ids.length === 0) {
    return [];
  }

  const { data } = await aqlQuery(
    q('transactions')
      .filter({ id: { $oneof: ids } })
      .options({ splits: 'inline' })
      .select('*'),
  );
  const transactions = new Map(
    (data as TransactionEntity[]).map(trans => [trans.id, trans]),
  );

  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );
  const fromRules = new Map<TransactionEntity['id'], CategoryEntity['id']>();
  for (const trans of transactions.values()) {
    const result = await runRules({ ...trans }, accounts, {
      createPayees: false,
    });
    if (result.category && result.category !== trans.category) {
      fromRules.set(trans.id, result.category);
    }
  }

  const history = await getPayeeHistory(
    [...transactions.values()].filter(trans => !fromRules.has(trans.id)),
  );

  return ids.map(id => {
    const ruleCategory = fromRules.get(id);
    if (ruleCategory) {
      return { id, category: ruleCategory, source: 'rule' };
    }

    const payee = transactions.get(id)?.payee;
    const payeeHistory = payee ? (history.get(payee) ?? []) : [];
    const payeeCategory =
      payeeHistory.length > 0 ? getProbableCategory(payeeHistory) : null;
    if (payeeCategory) {
      return { id, category: payeeCategory, source: 'payee' };
    }

    return { id, category: null, source: null };
  });
}

/**
 * The latest categorized transactions of each payee, newest first, picked
 * like category learning picks them.
 */
async function getPayeeHistory(
  transactions: TransactionEntity[],
): Promise<Map<string, db.DbViewTransaction[]>> {
  const payees = [
    ...new Set(
      transactions
        .map(trans => trans.payee)
        .filter((payee): payee is string => !!payee),
    ),
  ];
  if (payees.length === 0) {
    return new Map();
  }

  const dates = transactions.map(trans => trans.date).sort();
  const oldestDate = dates[0];
  const newestDate = [dates[dates.length - 1], currentDay()].sort()[1];

  const rows = await db.all<db.DbViewTransaction>(
    `SELECT t.* FROM v_transactions t
     LEFT JOIN accounts a ON a.id = t.account
     LEFT JOIN payees p ON p.id = t.payee
     WHERE t.date >= ? AND t.date <= ? AND t.is_parent = 0
       AND t.category IS NOT NULL AND a.closed = 0 AND p.learn_categories = 1
       AND t.payee IN (${payees.map(() => '?').join(', ')})
     ORDER BY t.date DESC, t.sort_order DESC`,
    [
      toDateRepr(subDays(oldestDate, HISTORY_DAYS)),
      toDateRepr(addDays(newestDate, HISTORY_DAYS)),
      ...payees,
    ],
  );

  const history = new Map<string, db.DbViewTransaction[]>();
  for (const [payee, payeeRows] of partitionByField(rows, 'payee')) {
    history.set(payee, payeeRows.slice(0, HISTORY_SIZE));
  }
  return history;
}
