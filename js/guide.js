// The guided path: Asha, Dev, Jaya, confirm, results, accept the note.
// The next step is worked out from the current state, so the guide still
// points the right way when someone wanders off the path.

import { choiceOf, isExplicit, noteStatus, suggestedNotes } from './state.js';

export const GUIDE_STEPS = 7;

const STOPS = [
  { step: 2, id: 'C01', target: 'approve', hint: 'Read why, then approve' },
  { step: 3, id: 'C04', target: 'approve', hint: 'Leave Dev alone' },
  { step: 4, id: 'C10', target: 'reject', hint: 'High risk. Reject this one' },
];

/** Returns { step, target, hint }, or null when the guide is off or finished. */
export function nextInGuide(state, rows) {
  if (!state.guideOn) return null;
  if (state.view === 'home') return { step: 1, target: 'start', hint: 'See your next steps' };
  if (state.view === 'learning') {
    const note = suggestedNotes(state, rows).find((item) => noteStatus(state, item) === 'asked');
    return note ? { step: 7, target: `use-${note.id}`, hint: 'Use the note' } : null;
  }
  if (state.view === 'results') return { step: 7, target: 'see-learning', hint: 'See what it learned' };
  if (state.phase === 'after') return { step: 7, target: 'nav-results', hint: 'Go to Results' };
  if (state.phase !== 'deciding') {
    return state.view === 'review'
      ? { step: 6, target: 'later', hint: 'Jump 30 days ahead' }
      : { step: 6, target: 'nav-review', hint: 'Go to Review' };
  }
  if (state.queueStopped) {
    return state.view === 'queue'
      ? { step: 2, target: 'restart', hint: 'Restart the queue' }
      : { step: 2, target: 'back', hint: 'Go back to Next steps' };
  }

  const stop = STOPS.find(({ id }) => !isExplicit(choiceOf(state, rows.find((row) => row.id === id))));
  if (state.view === 'edit') return { step: stop?.step ?? 5, target: null, hint: 'Save your change, or cancel' };
  if (stop) {
    const { name } = rows.find((row) => row.id === stop.id);
    if (state.view === 'queue') return { step: stop.step, target: `open-${stop.id}`, hint: `Open ${name}` };
    if (state.view === 'customer' && state.customerId === stop.id) {
      return state.rejecting
        ? { step: stop.step, target: 'reason-2', hint: 'Pick a reason' }
        : { step: stop.step, target: stop.target, hint: stop.hint };
    }
    return { step: stop.step, target: 'back', hint: 'Go back to Next steps' };
  }
  if (state.view === 'queue') return { step: 5, target: 'review', hint: 'Review and confirm' };
  if (state.view === 'review') return { step: 5, target: 'confirm', hint: 'Check, then confirm' };
  return { step: 5, target: 'back', hint: 'Go back to Next steps' };
}
