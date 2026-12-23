// Rajan's choices, the counts and the 30-day results. Everything is kept in
// memory, so a refresh or "Start the demo again" resets it. No screen code here.

import { LIMITS, MESSAGE_STEPS, applyRules, entersQueue, isDateAllowed, checkMessage, mayMessage } from './rules.js';

export const DECISIONS = {
  SELECTED: 'selected', // ticked, but not opened and approved
  APPROVED: 'approved',
  CHANGED: 'changed',
  REJECTED: 'rejected',
  UNDECIDED: 'undecided',
};
const { SELECTED, APPROVED, CHANGED, REJECTED, UNDECIDED } = DECISIONS;
const GOES_AHEAD = [SELECTED, APPROVED, CHANGED];

/** Turns the data file into queue rows by running the rules on each customer. */
export function loadRows(data) {
  return data.customers
    // The file holds only plans whose retries ended, so a halt date means "halted".
    .filter((customer) => entersQueue(customer.input.halted_on ? 'halted' : 'active'))
    .map((customer) => ({
      id: customer.customer_id,
      name: customer.first_name,
      english: customer.english_for_demo,
      outcome: customer.stored_outcome_if_approved,
      followUp: customer.follow_up ? loadFollowUp(customer) : null,
      ...applyRules({ input: customer.input, answer: customer.ai_output }),
    }));
}

/** The customer's reply goes back through the same rules as a new record. */
function loadFollowUp({ input, follow_up: followUp }) {
  const record = {
    ...input,
    today: followUp.reply.date,
    payment_messages_last_30: input.payment_messages_last_30 + 1,
    support_messages: [...(input.support_messages ?? []), followUp.reply],
  };
  return {
    reply: followUp.reply,
    english: followUp.english_for_demo,
    mayGetLink: mayMessage({ messagesStarted: 1, isLinkAfterReply: true }),
    ...applyRules({ input: record, answer: followUp.ai_output }),
    preSelected: false, // a second suggestion always needs a fresh approval
  };
}

export function createState(rows) {
  return {
    view: 'home', // home, queue, customer, edit, review, results, learning
    customerId: null,
    rejecting: false,
    guideOn: true,
    queueStopped: false,
    messagesStopped: false,
    messagesStarted: new Map(),
    phase: 'deciding', // deciding, confirmed, stopped, after
    notes: new Map(), // note id -> used or declined
    status: '', // the last result, shown beside the count
    opened: new Set(),
    choices: new Map(rows.map((row) => [row.id, { decision: row.preSelected ? SELECTED : UNDECIDED }])),
  };
}

export const choiceOf = (state, row) => state.choices.get(row.id);
export const isExplicit = (choice) => [APPROVED, CHANGED, REJECTED].includes(choice.decision);
export const goesAhead = (choice) => GOES_AHEAD.includes(choice.decision);

/** The step that will really happen: the merchant's own, or the suggested one. */
export function currentStep(state, row) {
  const choice = choiceOf(state, row);
  if (choice.decision === CHANGED) return { step: choice.step, stepDate: choice.stepDate, draft: choice.draft };
  return { step: row.step, stepDate: row.stepDate, draft: row.draft };
}

export const canDecide = (state) => state.phase === 'deciding' && !state.queueStopped;

/** A High risk row has to be opened before it can be ticked. */
export function canTick(state, row) {
  if (!canDecide(state) || !row.readable || isExplicit(choiceOf(state, row))) return false;
  return row.risk.level !== 'High' || state.opened.has(row.id);
}

// ---------------------------------------------------------------- choices

export function toggle(state, row) {
  if (!canTick(state, row)) return;
  const { decision } = choiceOf(state, row);
  state.choices.set(row.id, { decision: decision === SELECTED ? UNDECIDED : SELECTED });
}

export function approve(state, row) {
  if (canDecide(state) && row.readable) state.choices.set(row.id, { decision: APPROVED });
}

export function reject(state, row, reason) {
  if (canDecide(state)) state.choices.set(row.id, { decision: REJECTED, reason });
}

/** Undo clears the choice completely, so nothing happens until Rajan decides again. */
export function undo(state, row) {
  if (canDecide(state)) state.choices.set(row.id, { decision: UNDECIDED });
}

/** Returns the problems with an edit. An empty list means it can be saved. */
export function checkChange(state, row, change) {
  const problems = [];
  const before = currentStep(state, row);
  const sameMessage = (change.draft ?? '') === (before.draft ?? '');
  if (!change.step) return ['Choose a step.'];
  if (change.step === before.step && change.stepDate === before.stepDate && sameMessage) {
    return ['Nothing has changed yet. Change something, or press Cancel.'];
  }
  if (!isDateAllowed(change.step, change.stepDate, row.input)) problems.push('Choose a date in the allowed range.');
  if (MESSAGE_STEPS.includes(change.step)) problems.push(...checkMessage(change.draft, change.step));
  if (!change.reason) problems.push('Choose why you changed it.');
  return problems;
}

export function saveChange(state, row, change) {
  if (canDecide(state)) state.choices.set(row.id, { decision: CHANGED, ...change });
}

// ---------------------------------------------------------------- counts

/** The five groups on the confirm screen. Every customer is in exactly one. */
export function buckets(state, rows) {
  const result = { messages: [], waits: [], leftAlone: [], rejected: [], undecided: [] };
  for (const row of rows) {
    const choice = choiceOf(state, row);
    if (choice.decision === REJECTED) result.rejected.push(row);
    else if (!goesAhead(choice)) result.undecided.push(row);
    else {
      const { step } = currentStep(state, row);
      if (MESSAGE_STEPS.includes(step)) result.messages.push(row);
      else if (step === 'wait_until') result.waits.push(row);
      else result.leftAlone.push(row);
    }
  }
  return result;
}

export const readyCount = (state, rows) => rows.filter((row) => goesAhead(choiceOf(state, row))).length;

export function confirm(state, rows) {
  if (!canDecide(state) || readyCount(state, rows) === 0) return;
  for (const row of rows) {
    if (choiceOf(state, row).decision === SELECTED) state.choices.set(row.id, { decision: APPROVED });
  }
  // One message per failed payment, even if Rajan confirms again after a stop.
  for (const row of buckets(state, rows).messages) {
    const messagesStarted = state.messagesStarted.get(row.id) ?? 0;
    if (mayMessage({ messagesStarted })) state.messagesStarted.set(row.id, messagesStarted + 1);
  }
  state.phase = 'confirmed';
}

/** Within the first 10 minutes nothing has left, so a stop cancels every message. */
export function stopMessages(state) {
  if (state.phase !== 'confirmed') return;
  state.messagesStarted.clear();
  state.messagesStopped = true;
  state.phase = 'stopped';
}

/** After a stop, Rajan can change the choices and confirm again. */
export function decideAgain(state) {
  if (state.phase !== 'stopped') return;
  state.messagesStopped = false;
  state.phase = 'deciding';
}

// ---------------------------------------------------------------- after 30 days

/** Which line each customer gets after 30 days. */
export function resultFor(state, row) {
  const choice = choiceOf(state, row);
  const { step } = currentStep(state, row);

  if (choice.decision === REJECTED) return { kind: 'rejected' };
  if (goesAhead(choice) && state.messagesStopped && MESSAGE_STEPS.includes(step)) return { kind: 'message_stopped' };
  if (choice.decision === CHANGED) return { kind: step === row.step ? 'details_changed' : 'step_changed' };
  if (choice.decision === UNDECIDED && row.step !== 'leave_alone') return { kind: 'undecided' };
  return { kind: 'stored', outcome: row.outcome };
}

/** "Has left" customers who paid without a message. These are the AI's known errors. */
export function aiErrors(state, rows) {
  return rows.filter((row) => {
    const result = resultFor(state, row);
    return result.kind === 'stored' && row.answer?.judgement === 'has_left' && row.outcome.paid_within_30_days;
  });
}

export const changedOrRejected = (state, rows) =>
  rows.filter((row) => [CHANGED, REJECTED].includes(choiceOf(state, row).decision));

const NOTE_AFTER_MISTAKE = 'Do not treat a customer as gone only because they stopped opening the app.';

// Fixed wording. Reasons about the customer, such as "I know something else",
// say nothing about the AI, so they never lead to a note.
const NOTE_FOR_REASON = {
  'Wrong judgement': 'When the signs are mixed, say you are not sure.',
  'Wrong step': 'When two steps could fit, suggest the gentler one.',
  'Wrong wording': 'Keep messages short and plain.',
  'Too risky to message now': 'When a customer is upset, suggest leaving them alone.',
};

/** Suggested after a clear mistake, or after three changes for the same reason. */
export function suggestedNotes(state, rows) {
  const notes = aiErrors(state, rows)
    .filter((row) => row.answer.reasons.some(([field]) => field === 'last_app_use'))
    .slice(0, 1)
    .map((row) => ({ id: 'mistake', because: `${row.name} paid after we said "has left"`, text: NOTE_AFTER_MISTAKE }));

  const reasons = changedOrRejected(state, rows).map((row) => choiceOf(state, row).reason);
  for (const [i, [reason, text]] of Object.entries(NOTE_FOR_REASON).entries()) {
    const times = reasons.filter((given) => given === reason).length;
    if (times >= LIMITS.similarChanges) notes.push({ id: `reason-${i}`, because: `You chose "${reason}" ${times} times`, text });
  }
  return notes;
}

export const noteStatus = (state, note) => state.notes.get(note.id) ?? 'asked';

/** Illustration only. The two rates are assumptions, not results. */
export function illustration(merchant) {
  const payAgainToday = 20;
  const payAgainWithQueue = 30;
  const per = 100;
  const extra = (merchant.halted_this_month * (payAgainWithQueue - payAgainToday)) / per;
  return { payAgainToday, payAgainWithQueue, per, extra, monthly: extra * merchant.monthly_price_inr };
}
