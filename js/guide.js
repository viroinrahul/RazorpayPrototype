// The guided path: Asha, Dev, Jaya, confirm, 30 days later, accept the note.
// The next step is worked out from the current state, so the guide still
// points the right way when someone wanders off the path.

import { choiceOf, isExplicit } from './state.js';

export const GUIDE_STEPS = 7;

const STOPS = [
  { step: 2, id: 'C01', target: 'approve', hint: 'Read why, then approve the link' },
  { step: 3, id: 'C04', target: 'approve', hint: 'Agree to leave Dev alone' },
  { step: 4, id: 'C10', target: 'reject', hint: 'High risk. Reject, and speak to Jaya yourself' },
];

/** Returns { step, target, hint }, or null when the guide is off or finished. */
export function nextInGuide(state, rows) {
  if (!state.guideOn) return null;
  if (state.view === 'opening') return { step: 1, target: 'start', hint: 'See your next steps' };
  if (state.view === 'next') {
    return state.note === 'asked' ? { step: 7, target: 'use-note', hint: 'Accept the note for next month' } : null;
  }
  if (state.view === 'after') return { step: 7, target: 'see-changes', hint: 'See what changes next' };
  if (state.phase === 'after') return { step: 7, target: 'nav-after', hint: 'Go back to the 30-day results' };
  if (state.phase !== 'deciding') {
    return state.view === 'confirm'
      ? { step: 6, target: 'later', hint: 'Jump 30 days ahead' }
      : { step: 6, target: 'nav-confirm', hint: 'Go back to the confirm screen' };
  }
  if (state.queueStopped) {
    return state.view === 'queue'
      ? { step: 2, target: 'restart', hint: 'Restart the queue to go on' }
      : { step: 2, target: 'back', hint: 'Go back to the queue' };
  }

  const stop = STOPS.find(({ id }) => !isExplicit(choiceOf(state, rows.find((row) => row.id === id))));
  if (state.view === 'edit') return { step: stop?.step ?? 5, target: null, hint: 'Save your change, or cancel' };
  if (stop) {
    const { name } = rows.find((row) => row.id === stop.id);
    if (state.view === 'queue') return { step: stop.step, target: `open-${stop.id}`, hint: `Open ${name}` };
    if (state.view === 'customer' && state.customerId === stop.id) {
      return state.rejecting
        ? { step: stop.step, target: 'reason-2', hint: 'Choose a reason' }
        : { step: stop.step, target: stop.target, hint: stop.hint };
    }
    return { step: stop.step, target: 'back', hint: 'Go back to the queue' };
  }
  if (state.view === 'queue') return { step: 5, target: 'review', hint: 'Review and confirm' };
  if (state.view === 'confirm') return { step: 5, target: 'confirm', hint: 'Check the counts, then confirm' };
  return { step: 5, target: 'back', hint: 'Go back to the queue' };
}
