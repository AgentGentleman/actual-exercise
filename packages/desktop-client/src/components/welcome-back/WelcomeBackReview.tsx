import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type { CategorySuggestion } from '@actual-app/core/server/transactions/category-suggestions';
import type {
  AccountEntity,
  PayeeEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { useAccounts } from '#hooks/useAccounts';
import { usePayeesById } from '#hooks/usePayees';
import { useQuery } from '#hooks/useQuery';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { uncategorizedTransactions } from '#queries';

import { WelcomeBackReviewRow } from './WelcomeBackReviewRow';
import type { RowChoice } from './WelcomeBackReviewRow';

type WelcomeBackReviewProps = {
  onBack: () => void;
  onAccepted: (count: number) => void;
};

export function WelcomeBackReview({
  onBack,
  onAccepted,
}: WelcomeBackReviewProps) {
  const [learnCategories = 'true'] = useSyncedPref('learn-categories');
  const { data: accounts = [] } = useAccounts();
  const { data: payeesById = {} } = usePayeesById();
  const accountsById = new Map(accounts.map(account => [account.id, account]));
  // The shared "needs a category" query, live so later changes show up
  const { data: transactions } = useQuery<TransactionEntity>(
    () =>
      uncategorizedTransactions()
        .options({ splits: 'inline' })
        .orderBy([{ date: 'desc' }, { sort_order: 'desc' }])
        .select('*'),
    [],
  );
  const [suggestions, setSuggestions] = useState<
    Map<TransactionEntity['id'], CategorySuggestion>
  >(new Map());
  // What the user changed; anything not here follows the suggestion
  const [choices, setChoices] = useState<
    Map<TransactionEntity['id'], RowChoice>
  >(new Map());

  useEffect(() => {
    const missingIds = (transactions ?? [])
      .map(trans => trans.id)
      .filter(id => !suggestions.has(id));
    if (missingIds.length === 0) {
      return;
    }

    let isCancelled = false;
    void send('transactions-suggest-categories', { ids: missingIds }).then(
      result => {
        if (!isCancelled) {
          setSuggestions(prev => {
            const next = new Map(prev);
            for (const suggestion of result) {
              next.set(suggestion.id, suggestion);
            }
            return next;
          });
        }
      },
    );
    return () => {
      isCancelled = true;
    };
  }, [transactions, suggestions]);

  function getChoice(id: TransactionEntity['id']): RowChoice {
    const suggested = suggestions.get(id)?.category ?? null;
    return (
      choices.get(id) ?? { category: suggested, isChecked: suggested !== null }
    );
  }

  function setChoice(id: TransactionEntity['id'], choice: Partial<RowChoice>) {
    setChoices(prev => new Map(prev).set(id, { ...getChoice(id), ...choice }));
  }

  const isLoading =
    transactions === null ||
    transactions.some(trans => !suggestions.has(trans.id));
  const unsuggestedCount = (transactions ?? []).filter(
    trans => suggestions.get(trans.id)?.category == null,
  ).length;
  const accepted = isLoading
    ? []
    : transactions.flatMap(trans => {
        const { category, isChecked } = getChoice(trans.id);
        return isChecked && category ? [{ id: trans.id, category }] : [];
      });
  const [isAccepting, setIsAccepting] = useState(false);

  async function onAcceptAll() {
    setIsAccepting(true);
    // One undoable batch, learning like manual categorizing does, so a
    // single undo reverts every category and any rule it learned
    await send('transactions-batch-update', {
      updated: accepted,
      learnCategories: String(learnCategories) === 'true',
    });
    setIsAccepting(false);
    onAccepted(accepted.length);
  }

  return (
    <View style={{ gap: 15 }}>
      {isLoading ? (
        <Text style={{ color: theme.pageTextSubdued }}>
          <Trans>Finding suggestions…</Trans>
        </Text>
      ) : (
        <>
          <View style={{ gap: 4 }}>
            <Text>
              <Trans count={transactions.length}>
                {{ count: transactions.length }} transactions need a category
              </Trans>
            </Text>
            {unsuggestedCount > 0 && (
              <Text style={{ color: theme.pageTextSubdued }}>
                <Trans count={unsuggestedCount}>
                  {{ count: unsuggestedCount }} couldn't be suggested
                </Trans>
              </Text>
            )}
          </View>
          <View
            style={{
              maxHeight: 400,
              overflowY: 'auto',
              border: '1px solid ' + theme.tableBorder,
              borderRadius: 4,
            }}
          >
            {transactions.map(trans => (
              <WelcomeBackReviewRow
                key={trans.id}
                transaction={trans}
                accountName={accountsById.get(trans.account)?.name ?? ''}
                payeeName={getPayeeName(
                  trans.payee ? payeesById[trans.payee] : undefined,
                  accountsById,
                )}
                source={suggestions.get(trans.id)?.source ?? null}
                choice={getChoice(trans.id)}
                onChange={choice => setChoice(trans.id, choice)}
              />
            ))}
          </View>
        </>
      )}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          gap: 10,
        }}
      >
        <Button onPress={onBack}>
          <Trans>Back</Trans>
        </Button>
        <Button
          variant="primary"
          isDisabled={accepted.length === 0 || isAccepting}
          onPress={onAcceptAll}
        >
          <Trans>Accept all</Trans>
        </Button>
      </View>
    </View>
  );
}

function getPayeeName(
  payee: PayeeEntity | undefined,
  accountsById: Map<AccountEntity['id'], AccountEntity>,
) {
  if (payee?.transfer_acct) {
    return accountsById.get(payee.transfer_acct)?.name ?? '';
  }
  return payee?.name ?? '';
}
