import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { listen } from '@actual-app/core/platform/client/connection';
import * as undo from '@actual-app/core/platform/client/undo';
import * as monthUtils from '@actual-app/core/shared/months';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOverspentCategories } from '#hooks/useOverspentCategories';
import { useSheetValue } from '#hooks/useSheetValue';
import * as bindings from '#spreadsheet/bindings';
import { undo as undoLastChange } from '#undo';

import { WelcomeBackOverspent } from './WelcomeBackOverspent';
import type { OverspentCategory } from './WelcomeBackOverspent';
import { WelcomeBackReview } from './WelcomeBackReview';

export function WelcomeBackModal() {
  const [step, setStep] = useState<'summary' | 'review'>('summary');
  // How many Accept all just categorized, until that is undone
  const [acceptedCount, setAcceptedCount] = useState<number | null>(null);

  // Undoing Accept all keeps the panel open, so its numbers can go back
  useEffect(() => {
    undo.setUndoState('openModal', { name: 'welcome-back' });
    return () => {
      undo.setUndoState('openModal', null);
    };
  }, []);

  // Any undo, from here or Ctrl+Z, makes the notice stale
  useEffect(() => listen('undo-event', () => setAcceptedCount(null)), []);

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
            <WelcomeBackReview
              onBack={() => setStep('summary')}
              onAccepted={count => {
                setAcceptedCount(count);
                setStep('summary');
              }}
            />
          ) : (
            <>
              {acceptedCount !== null && (
                <AcceptedNotice
                  count={acceptedCount}
                  onUndo={() => {
                    setAcceptedCount(null);
                    undoLastChange();
                  }}
                />
              )}
              <WelcomeBackSummary
                onClose={() => state.close()}
                onReview={() => {
                  setAcceptedCount(null);
                  setStep('review');
                }}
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

type AcceptedNoticeProps = {
  count: number;
  onUndo: () => void;
};

// Shown in the panel rather than as a toast: toasts sit below modals, so
// one would be hidden behind this panel
function AcceptedNotice({ count, onUndo }: AcceptedNoticeProps) {
  return (
    <View
      data-testid="welcome-back-accepted"
      aria-live="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '6px 10px',
        marginBottom: 15,
        borderRadius: 4,
        border: '1px solid ' + theme.noticeBorder,
        backgroundColor: theme.noticeBackgroundLight,
        color: theme.noticeText,
      }}
    >
      <Text>
        <Trans count={count}>Categorized {{ count }} transactions</Trans>
      </Text>
      <Button variant="bare" onPress={onUndo}>
        <Trans>Undo</Trans>
      </Button>
    </View>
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
