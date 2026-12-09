import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

const MAX_OVERSPENT_SHOWN = 5;

export type OverspentCategory = {
  category: CategoryEntity;
  amount: IntegerAmount;
};

type WelcomeBackOverspentProps = {
  // Sorted with the largest overspend first
  overspent: OverspentCategory[];
  onSelect: () => void;
};

export function WelcomeBackOverspent({
  overspent,
  onSelect,
}: WelcomeBackOverspentProps) {
  const format = useFormat();
  const shown = overspent.slice(0, MAX_OVERSPENT_SHOWN);
  const moreCount = overspent.length - shown.length;

  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontWeight: 600 }}>
        <Trans>Overspent this month</Trans>
      </Text>
      {shown.map(({ category, amount }) => (
        <Button
          key={category.id}
          variant="bare"
          onPress={onSelect}
          style={{
            justifyContent: 'space-between',
            gap: 10,
            padding: '4px 6px',
          }}
        >
          <Text
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {category.name}
          </Text>
          <FinancialText style={{ color: theme.errorText, flexShrink: 0 }}>
            {format(Math.abs(amount), 'financial')}
          </FinancialText>
        </Button>
      ))}
      {moreCount > 0 && (
        <Text style={{ color: theme.pageTextSubdued, padding: '0 6px' }}>
          <Trans count={moreCount}>+{{ count: moreCount }} more</Trans>
        </Text>
      )}
    </View>
  );
}
