import { Trans, useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { CategorySuggestion } from '@actual-app/core/server/transactions/category-suggestions';
import type { TransactionEntity } from '@actual-app/core/types/models';
import { format as formatDate, parseISO } from 'date-fns';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { FinancialText } from '#components/FinancialText';
import { Checkbox } from '#components/forms';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';

export type RowChoice = {
  category: string | null;
  isChecked: boolean;
};

type WelcomeBackReviewRowProps = {
  transaction: TransactionEntity;
  accountName: string;
  payeeName: string;
  source: CategorySuggestion['source'];
  choice: RowChoice;
  onChange: (choice: Partial<RowChoice>) => void;
};

export function WelcomeBackReviewRow({
  transaction,
  accountName,
  payeeName,
  source,
  choice,
  onChange,
}: WelcomeBackReviewRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';

  return (
    <View
      data-testid="welcome-back-review-row"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: '6px 10px',
        borderBottom: '1px solid ' + theme.tableBorder,
        backgroundColor: theme.tableBackground,
        color: theme.tableText,
      }}
    >
      <Checkbox
        aria-label={t('Include this transaction')}
        checked={choice.isChecked}
        onChange={e => onChange({ isChecked: e.target.checked })}
      />
      <Text style={{ width: 80, flexShrink: 0 }}>
        {formatDate(parseISO(transaction.date), dateFormat)}
      </Text>
      <Text style={{ width: 110, flexShrink: 0, ...ellipsis }}>
        {accountName}
      </Text>
      <Text style={{ flex: 1, minWidth: 0, ...ellipsis }}>{payeeName}</Text>
      <FinancialText style={{ width: 90, flexShrink: 0, textAlign: 'right' }}>
        {format(transaction.amount, 'financial')}
      </FinancialText>
      <View style={{ width: 180, flexShrink: 0 }}>
        <CategoryAutocomplete
          value={choice.category}
          inputProps={{
            placeholder: t('Select category...'),
            'aria-label': t('Category'),
          }}
          onSelect={category => {
            onChange({ category, isChecked: category !== null });
          }}
        />
      </View>
      <View style={{ width: 95, flexShrink: 0 }}>
        {source && (
          <Text
            style={{
              alignSelf: 'flex-start',
              padding: '2px 6px',
              borderRadius: 4,
              fontSize: 11,
              backgroundColor: theme.pillBackground,
              color: theme.pillText,
              border: '1px solid ' + theme.pillBorder,
              whiteSpace: 'nowrap',
            }}
          >
            {source === 'rule' ? (
              <Trans>Rule</Trans>
            ) : (
              <Trans>Payee history</Trans>
            )}
          </Text>
        )}
      </View>
    </View>
  );
}

const ellipsis = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;
