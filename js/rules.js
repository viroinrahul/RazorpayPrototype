// The fixed rules around the AI. No screen code here, so every rule can be
// tested on its own (tests/rules.test.mjs).
//
// Order for each customer:
//   1. entersQueue        only plans that stopped after every retry
//   2. buildAiInput       remove personal details; skip the AI if opted out
//   3. (the AI answers)   in this demo the answer is stored in data/
//   4. checkAiAnswer      reject broken or disallowed answers
//   5. annoyanceRisk      count messages, then let the AI only raise the risk
//   6. isPreSelected      low risk only
//
// Limits marked "starting value" are assumptions. They have not been tested.

export const LIMITS = {
  waitDaysAfterHalt: 30,
  pauseDays: 60, // starting value
  messageCharacters: 300,
  mediumRiskMessages: 2, // starting value
  highRiskMessages: 3, // starting value
  replyDays: 7, // starting value
  stopMinutes: 10, // starting value
  similarChanges: 3, // starting value
};

export const JUDGEMENTS = ['still_wants_it', 'not_sure', 'has_left'];
export const CONFIDENCE = ['high', 'medium', 'low'];
export const TONES = ['none', 'mild', 'strong'];
export const STEPS = ['send_link', 'wait_until', 'offer_pause', 'ask_question', 'leave_alone'];
export const MESSAGE_STEPS = ['send_link', 'offer_pause', 'ask_question'];
export const DATED_STEPS = ['wait_until', 'offer_pause'];
export const RISK_LEVELS = ['Low', 'Medium', 'High'];

const STEPS_ALLOWED_FOR = {
  still_wants_it: ['send_link', 'wait_until', 'offer_pause', 'leave_alone'],
  not_sure: ['ask_question', 'leave_alone'],
  has_left: ['leave_alone'],
};

// The only fields the AI may see. Anything else, such as the name, is dropped.
export const AI_INPUT_FIELDS = [
  'customer_id', 'today', 'halted_on', 'months_paid', 'failed_cycles_last_12_months',
  'failure_reason', 'mandate_status', 'last_app_use', 'app_days_last_30',
  'app_days_previous_30', 'support_messages', 'payment_messages_last_30',
  'opted_out', 'merchant_notes',
];

const TEMPLATES = {
  send_link: 'Hi {first_name}, your last payment did not go through. You can pay {price} and set up AutoPay again here: {payment_link}',
  offer_pause: 'Hi {first_name}, would you like to pause your plan until {step_date}? Nothing will be charged until then. Reply YES to pause.',
  ask_question: 'Hi {first_name}, your plan has stopped because a payment failed. Do you still want to keep it? Reply YES or NO.',
};

const OPT_OUT_LINE = 'Reply STOP to opt out.';

// ---------------------------------------------------------------- dates

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function firstOfNextMonth(isoDate) {
  const [year, month] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/** First and last date allowed for a dated step. */
export function dateRange(step, input) {
  const min = addDays(input.today, 1);
  if (step === 'wait_until') return { min, max: addDays(input.halted_on, LIMITS.waitDaysAfterHalt) };
  if (step === 'offer_pause') return { min, max: addDays(input.today, LIMITS.pauseDays) };
  return null;
}

export function isDateAllowed(step, date, input) {
  const range = dateRange(step, input);
  if (!range) return date === null;
  return typeof date === 'string' && ISO_DATE.test(date) && date >= range.min && date <= range.max;
}

// ---------------------------------------------------------------- before the AI

/** Rule 1. Cancelled and paused plans never enter the queue. */
export function entersQueue(planStatus) {
  return planStatus === 'halted';
}

/** Rule 3. Keep only the allowed fields and hide contact details typed in messages. */
export function buildAiInput(record) {
  const input = {};
  for (const field of AI_INPUT_FIELDS) input[field] = record[field] ?? null;
  if (Array.isArray(input.support_messages)) {
    input.support_messages = input.support_messages.map((message) => ({
      ...message,
      text: hideContactDetails(message.text),
    }));
  }
  return input;
}

export function hideContactDetails(text) {
  return text
    .replace(/[\w.+-]+@[\w.-]+/g, '[hidden]') // email or UPI ID
    .replace(/\+?\d(?:[\s-]?\d){8,}/g, '[hidden]'); // phone, account or card number
}

// ---------------------------------------------------------------- after the AI

/**
 * Rules 1 to 3 and 5. Returns a list of problems. An empty list means the
 * answer can be shown. Any problem means the merchant decides alone.
 */
export function checkAiAnswer(answer, input) {
  if (!answer || typeof answer !== 'object') return ['No readable answer'];
  const problems = [];
  const need = (ok, problem) => { if (!ok) problems.push(problem); };

  need(JUDGEMENTS.includes(answer.judgement), 'Unknown judgement');
  need(CONFIDENCE.includes(answer.confidence), 'Unknown confidence');
  need(STEPS.includes(answer.step), 'Unknown step');
  need(TONES.includes(answer.complaint_tone), 'Unknown complaint tone');
  need(typeof answer.evidence_against === 'string', 'No evidence against');
  need(Array.isArray(answer.missing_fields), 'No list of missing fields');
  need(typeof answer.instruction_in_customer_text === 'boolean', 'No instruction flag');
  need(
    Array.isArray(answer.reasons) && answer.reasons.length >= 1 && answer.reasons.length <= 3
      && answer.reasons.every((reason) => Array.isArray(reason)
        && AI_INPUT_FIELDS.includes(reason[0]) && typeof reason[1] === 'string'),
    'Reasons must be 1 to 3 pairs of field and sentence',
  );
  if (problems.length) return problems;

  need(answer.judgement !== 'not_sure' || answer.confidence === 'low', 'Not sure must have low confidence');
  need(STEPS_ALLOWED_FOR[answer.judgement].includes(answer.step), 'Step does not fit the judgement');
  need(isDateAllowed(answer.step, answer.step_date, input), 'Date is not allowed');

  if (MESSAGE_STEPS.includes(answer.step)) {
    problems.push(...checkMessage(answer.message?.text, answer.step));
  } else {
    need(answer.message === null, 'This step cannot have a message');
  }
  return problems;
}

/** Rule 5. Used for the AI's drafts and for the merchant's own edits. */
export function checkMessage(text, step) {
  if (typeof text !== 'string' || !text.trim()) return ['Write a message first.'];
  const problems = [];
  const allowed = ['first_name', 'price', 'step_date'];
  if (step === 'send_link') allowed.push('payment_link');

  if (text.length >= LIMITS.messageCharacters) {
    problems.push(`Keep the message under ${LIMITS.messageCharacters} characters.`);
  }
  if (/(₹|\brs\b\.?|\binr\b|\brupees?\b|रुपये)\s*\d|\d[\d,.]*\s*(₹|rs\b|inr\b|rupees?\b|रुपये|%)/i.test(text)) {
    problems.push('Do not type an amount. Use {price}.');
  }
  if (/https?:|www\.|\b[a-z0-9-]+\.(com|in|co|io|me|app|net|org|link|example)\b/i.test(text)) {
    problems.push('Do not type a link. Use {payment_link}, and only with the step "Send a payment link".');
  }
  const placeholders = [...text.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]);
  const unknown = placeholders.filter((name) => !allowed.includes(name));
  if (unknown.length) {
    problems.push(`{${unknown[0]}} cannot be used in this message.`);
  } else if (/[{}]/.test(text.replace(/\{[^{}]*\}/g, ''))) {
    problems.push('A { or } is missing its partner.');
  }
  if (step === 'send_link' && !placeholders.includes('payment_link')) {
    problems.push('Add {payment_link}, so the customer can pay.');
  }
  return problems;
}

export function fillPlaceholders(text, values) {
  return text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}

/** Rule 5, second half. The opt-out line is added by code, never by the AI. */
export function fillMessage(text, values) {
  return `${fillPlaceholders(text, values)}\n${OPT_OUT_LINE}`;
}

/**
 * Rule 4. We start one message per failed payment. The link sent after a
 * customer's reply is the only extra.
 */
export function mayMessage({ messagesStarted, isLinkAfterReply = false, extraLinkSent = false }) {
  if (isLinkAfterReply) return messagesStarted === 1 && !extraLinkSent;
  return messagesStarted === 0;
}

export function templateFor(step) {
  return TEMPLATES[step] ?? null;
}

// ---------------------------------------------------------------- annoyance risk

function riskFromCount(input) {
  if (input.opted_out || input.payment_messages_last_30 >= LIMITS.highRiskMessages) return 'High';
  if (input.payment_messages_last_30 >= LIMITS.mediumRiskMessages) return 'Medium';
  return 'Low';
}

const RISK_FROM_TONE = { none: 'Low', mild: 'Medium', strong: 'High' };
const TONE_SENTENCE = {
  none: 'no complaint found',
  mild: 'customer sounds unhappy',
  strong: 'customer has complained or asked you to stop',
};

/** The higher level wins, so the AI can raise the risk but never lower it. */
export function annoyanceRisk(input, tone) {
  const fromRules = riskFromCount(input);
  const fromTone = RISK_FROM_TONE[tone] ?? 'Low';
  const level = RISK_LEVELS[Math.max(RISK_LEVELS.indexOf(fromRules), RISK_LEVELS.indexOf(fromTone))];
  const count = input.payment_messages_last_30;
  const reason = input.opted_out
    ? 'this customer has opted out of messages.'
    : `${count} payment ${count === 1 ? 'message' : 'messages'} from you in the last 30 days; ${TONE_SENTENCE[tone] ?? 'tone not read'}.`;
  return { fromRules, fromTone, level, reason };
}

// ---------------------------------------------------------------- selection and baseline

/** Rule 6. Low risk only, and never when the customer's text gives orders. */
export function isPreSelected({ readable, risk, answer }) {
  return readable && risk.level === 'Low' && !answer?.instruction_in_customer_text;
}

/** The simple rule we compare the AI with. It sees only the failure reason. */
export function fixedRule(input) {
  if (input.failure_reason === 'insufficient_funds') {
    return { step: 'wait_until', date: firstOfNextMonth(input.today) };
  }
  if (input.failure_reason === 'mandate_paused') return { step: 'ask_question', date: null };
  return { step: 'send_link', date: null };
}

/** What the merchant may choose. Nobody can message a customer who opted out. */
export function stepsForMerchant(input) {
  return input.opted_out ? ['leave_alone'] : STEPS;
}

/** Runs every rule for one customer and returns the row the screens use. */
export function applyRules({ input: record, answer: storedAnswer }) {
  const input = buildAiInput(record);
  const fixed = fixedRule(input);

  if (input.opted_out) {
    return {
      input, fixed, answer: null, readable: true, optedOut: true, problems: [],
      group: 'has_left', step: 'leave_alone', stepDate: null, draft: null,
      risk: annoyanceRisk(input, 'none'), preSelected: false,
    };
  }

  const problems = checkAiAnswer(storedAnswer, input);
  const readable = problems.length === 0;
  const answer = readable ? storedAnswer : null;
  const risk = annoyanceRisk(input, answer?.complaint_tone);
  return {
    input, fixed, answer, readable, optedOut: false, problems,
    group: answer?.judgement ?? 'not_sure',
    step: answer?.step ?? null,
    stepDate: answer?.step_date ?? null,
    draft: answer?.message?.text ?? null,
    risk,
    preSelected: isPreSelected({ readable, risk, answer }),
  };
}
