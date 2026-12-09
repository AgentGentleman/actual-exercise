import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';

import { useLocalPref } from '#hooks/useLocalPref';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

const DAYS_AWAY_BEFORE_WELCOME_BACK = 7;

/**
 * Decides once per budget open whether to show the "Welcome back" panel,
 * then records today as the last visit.
 */
export function WelcomeBackAutoOpen() {
  const [budgetId] = useMetadataPref('id');

  // Keyed by budget so switching budgets counts as a fresh open
  return budgetId ? <WelcomeBackCheck key={budgetId} /> : null;
}

function WelcomeBackCheck() {
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  const { isNarrowWidth } = useResponsive();
  const [lastSeen, setLastSeen] = useLocalPref('welcomeBack.lastSeen');
  // null until the decision is made; true while the panel waits to open
  const shouldOpen = useRef<boolean | null>(null);

  useEffect(() => {
    if (shouldOpen.current === null) {
      const today = getToday();
      shouldOpen.current =
        !isNarrowWidth && shouldShowWelcomeBack(lastSeen, today);
      setLastSeen(today);
    }

    // Modals close on navigation, so wait until the start page redirect
    // away from `/` has happened before opening the panel
    if (shouldOpen.current && pathname !== '/') {
      shouldOpen.current = false;
      dispatch(pushModal({ modal: { name: 'welcome-back' } }));
    }
  }, [dispatch, isNarrowWidth, lastSeen, pathname, setLastSeen]);

  return null;
}

function shouldShowWelcomeBack(
  lastSeen: string | undefined,
  today: string,
): boolean {
  // Kept despite the type: the pref is parsed from localStorage, so it can
  // hold any JSON, and a non-string such as `["2026-01-01"]` would still
  // pass the date regex once coerced to a string
  if (
    typeof lastSeen !== 'string' ||
    !monthUtils.isValidYearMonthDay(lastSeen)
  ) {
    return false;
  }
  // Negative for a date in the future, which never shows the panel
  const daysAway = monthUtils.differenceInCalendarDays(today, lastSeen);
  return daysAway >= DAYS_AWAY_BEFORE_WELCOME_BACK;
}

function getToday(): string {
  // Not `monthUtils.currentDay()`: that is pinned to 2017-01-01 under
  // Playwright, while the time away must be measured on the real clock
  return monthUtils.dayFromDate(new Date());
}
