import { useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOverspentCategories } from '#hooks/useOverspentCategories';
import { useSheetValue } from '#hooks/useSheetValue';
import * as bindings from '#spreadsheet/bindings';

import { WelcomeBackOverspent } from './WelcomeBackOverspent';
import type { OverspentCategory } from './WelcomeBackOverspent';
import { WelcomeBackReview } from './WelcomeBackReview';

export function WelcomeBackModal() {
  const [step, setStep] = useState<'summary' | 'review'>('summary');

  return (
    <Modal
      name="welcome-back"
      ariaLabelledBy="welcome-back-modal-title"
      containerProps={{ style: { width: step === 'review' ? 780 : 400 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <span id="welcome-back-modal-title">
                <Trans>Welcome back</Trans>
              </span>
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          {step === 'review' ? (
            <WelcomeBackReview onBack={() => setStep('summary')} />
          ) : (
            <>
              <WelcomeBackSummary
                onClose={() => state.close()}
                onReview={() => setStep('review')}
              />
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'flex-end',
                  marginTop: 20,
                }}
              >
                <InitialFocus>
                  <Button variant="primary" onPress={() => state.close()}>
                    <Trans>Dismiss</Trans>
                  </Button>
                </InitialFocus>
              </View>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

type WelcomeBackSummaryProps = {
  onClose: () => void;
  onReview: () => void;
};

function WelcomeBackSummary({ onClose, onReview }: WelcomeBackSummaryProps) {
  const navigate = useNavigate();
  const [, setBudgetStartMonth] = useLocalPref('budget.startMonth');
  const month = monthUtils.currentMonth();
  // The same live binding as the titlebar badge, so the two always agree
  const count: number | null = useSheetValue(bindings.uncategorizedCount());
  // Live sheet bindings, for envelope and tracking budgets alike
  const { categories, amountsByCategory } = useOverspentCategories({ month });

  if (count === null) {
    return null;
  }

  const overspent: OverspentCategory[] = categories
    .map(category => ({
      category,
      amount: amountsByCategory.get(category.id) ?? 0,
    }))
    // Balances are negative, so the largest overspend sorts first
    .sort((a, b) => a.amount - b.amount);

  if (count <= 0 && overspent.length === 0) {
    return (
      <Text>
        <Trans>You're all caught up</Trans>
      </Text>
    );
  }

  return (
    <View style={{ gap: 15 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <Text>
          <Trans count={count}>{{ count }} transactions need a category</Trans>
        </Text>
        {count > 0 && (
          <Button onPress={onReview}>
            <Trans>Review</Trans>
          </Button>
        )}
      </View>
      {overspent.length > 0 && (
        <WelcomeBackOverspent
          overspent={overspent}
          onSelect={() => {
            onClose();
            setBudgetStartMonth(month);
            navigate('/budget');
          }}
        />
      )}
    </View>
  );
}
