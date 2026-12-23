// Words, dates and small helpers shared by the screens.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function parts(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return { year, month: MONTHS[month - 1], day };
}
export const shortDate = (iso) => `${parts(iso).day} ${parts(iso).month.slice(0, 3)}`;
export const longDate = (iso) => `${parts(iso).day} ${parts(iso).month}`;
export const fullDate = (iso) => `${longDate(iso)} ${parts(iso).year}`;
export const rupees = (amount) => `₹${amount.toLocaleString('en-IN')}`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const JUDGEMENT_WORDS = { still_wants_it: 'Still wants it', not_sure: 'Not sure', has_left: 'Has left' };
export const CONFIDENCE_WORDS = { high: 'High', medium: 'Medium', low: 'Low' };
export const DECISION_WORDS = {
  selected: 'Selected',
  approved: 'Approved',
  changed: 'Changed',
  rejected: 'Rejected',
  undecided: 'Not decided',
};

export const STEP_NAMES = {
  send_link: 'Send a payment link',
  wait_until: 'Wait until a date',
  offer_pause: 'Offer a pause',
  ask_question: 'Ask one question',
  leave_alone: 'Leave alone',
};

export function stepWords(step, date) {
  if (step === 'wait_until' && date) return `Wait until ${shortDate(date)}`;
  if (step === 'offer_pause' && date) return `Offer a pause until ${shortDate(date)}`;
  return STEP_NAMES[step] ?? 'No suggestion';
}

/** What happens after each step is approved. */
export function afterApproval(step, date, replyDays) {
  return {
    send_link: 'When they pay, the old plan closes. No double charge.',
    wait_until: `Nothing is sent. Comes back to you${date ? ` on ${shortDate(date)}` : ''}.`,
    offer_pause: `If they say YES, comes back to you${date ? ` on ${shortDate(date)}` : ''}. No reply in ${replyDays} days: left alone.`,
    ask_question: `Their reply comes back to you. No reply in ${replyDays} days: left alone.`,
    leave_alone: 'Nothing is sent. You can change this until you confirm.',
  }[step];
}

/** Said after an approval, both in the list and on the customer screen. */
export function approvedWords(step) {
  if (step === 'leave_alone') return 'Approved. No message will be sent.';
  if (step === 'wait_until') return 'Approved. Nothing is sent while you wait.';
  return 'Approved.';
}

// English meanings of the AI's Hindi and mixed drafts, for viewers of the demo.
// They were written by Claude Opus 5.6 while building the demo. They are not
// part of the stored AI answers.
export const DRAFT_IN_ENGLISH = {
  C03: 'Hi {first_name}, all the best for your exams! We can pause your plan until {step_date}. Nothing will be charged until then. If you want a pause, reply YES.',
  C05: 'Hi {first_name}, AutoPay has to be set up again for your new bank account. You can pay {price} and set up AutoPay here: {payment_link}',
  C10: 'Hello {first_name}, sorry for the repeated messages. The payment did not go through because of a technical problem at the bank. You can pay {price} and start AutoPay again here: {payment_link}',
  C11: 'Hi {first_name}, your plan is on hold right now. Do you want to continue it? Reply YES or NO. If you do not reply, we will not ask again.',
};
