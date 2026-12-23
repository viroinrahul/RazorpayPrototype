// One function per screen. Each returns HTML for the current state.
// Nothing here changes the state; that happens in app.js.

import {
  DATED_STEPS, JUDGEMENTS, LIMITS, MESSAGE_STEPS, dateRange, fillMessage, fillPlaceholders, stepsForMerchant,
} from './rules.js';
import {
  aiErrors, buckets, canDecide, canTick, changedOrRejected, checkChange, choiceOf, currentStep,
  goesAhead, illustration, isExplicit, readyCount, resultFor,
} from './state.js';
import {
  CONFIDENCE_WORDS, DECISION_WORDS, DRAFT_IN_ENGLISH, JUDGEMENT_WORDS, STEP_NAMES,
  afterApproval, approvedWords, esc, fullDate, longDate, plural, rupees, shortDate, stepWords,
} from './text.js';
import { GUIDE_STEPS } from './guide.js';

export const EDIT_REASONS = ['Wrong judgement', 'Wrong step', 'Wrong wording', 'I know something else'];

// ---------------------------------------------------------------- small pieces

const ICONS = {
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  note: '<path d="M6 4h9l4 4v12H6zM9.5 12h6M9.5 16h4"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  cross: '<path d="m7 7 10 10M17 7 7 17"/>',
  flag: '<path d="M6 21V4h11l-2.5 4L17 12H6"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function button(ctx, { key, action, label, kind = 'secondary', id = '', disabled = false, value = '', aria = '' }) {
  const next = ctx.next?.target === key ? ' is-next' : '';
  return `<button type="button" class="button ${kind}${next}" data-key="${key}" data-action="${action}"
    data-id="${id}" data-value="${esc(value)}" ${aria ? `aria-label="${esc(aria)}"` : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;
}

const riskChip = (level) => `<span class="chip risk-${level.toLowerCase()}">${level}</span>`;
const stateChip = (decision) => `<span class="chip state-${decision}">${DECISION_WORDS[decision]}</span>`;
const bar = (left, right) => `<div class="bar"><p class="bar-status">${left}</p><div class="bar-buttons">${right}</div></div>`;

/** Hindi in Devanagari needs its own language tag; Hinglish is in Latin letters. */
const quote = (message, english) => `
  <blockquote>
    <p lang="${message.language === 'hi' ? 'hi' : message.language === 'mixed' ? 'hi-Latn' : 'en'}">${esc(message.text)}</p>
    ${english ? `<p class="english">In English: ${esc(english)}</p>` : ''}
    <footer>Customer's message, ${shortDate(message.date)}</footer>
  </blockquote>`;

function messageValues(ctx, row, stepDate) {
  return {
    first_name: row.name,
    price: rupees(ctx.merchant.monthly_price_inr),
    payment_link: `pay.example/${row.id}`,
    step_date: stepDate ? longDate(stepDate) : '(choose a date)',
  };
}

export function previewText(ctx, row, draft, stepDate) {
  return fillMessage(draft, messageValues(ctx, row, stepDate));
}

// ---------------------------------------------------------------- frame

function guideStrip(ctx) {
  if (!ctx.next) return '';
  return `<div class="guide">
    <p><strong>Guide ${ctx.next.step} of ${GUIDE_STEPS}</strong> ${esc(ctx.next.hint)}</p>
    <button type="button" class="link" data-key="skip" data-action="skip-guide">Skip the guide</button>
  </div>`;
}

export function canVisit(state, view) {
  if (view === 'confirm') return state.phase !== 'after';
  if (view === 'after' || view === 'next') return state.phase === 'after';
  return true;
}

function nav(ctx) {
  const items = [
    ['queue', 'Queue', 'list', ['queue', 'customer', 'edit']],
    ['confirm', 'Confirm', 'check', ['confirm']],
    ['after', 'After 30 days', 'calendar', ['after']],
    ['next', 'What changes next', 'note', ['next']],
  ];
  return `<nav aria-label="Demo screens">${items.map(([view, label, iconName, views]) => {
    const current = views.includes(ctx.state.view);
    const next = ctx.next?.target === `nav-${view}` ? ' is-next' : '';
    return `<button type="button" class="nav-item${next}" data-key="nav-${view}" data-action="go" data-value="${view}"
      ${current ? 'aria-current="page"' : ''} ${canVisit(ctx.state, view) ? '' : 'disabled'}>${icon(iconName)}<span>${label}</span></button>`;
  }).join('')}</nav>`;
}

const header = (ctx) => `<header class="top">
  <p class="merchant"><span class="avatar" aria-hidden="true">R</span>${esc(ctx.merchant.name)}. ${esc(ctx.merchant.owner_first_name)}, owner.</p>
  ${guideStrip(ctx)}
</header>`;

export function render(ctx) {
  if (ctx.state.view === 'opening') return `<div class="opening">${header(ctx)}${opening(ctx)}</div>`;
  const screens = { queue, customer, edit, confirm: confirmScreen, after: afterScreen, next: nextScreen };
  const today = ctx.state.phase === 'after' ? ctx.dates.thirty_day_window_ends : ctx.dates.queue_opened;
  return `<div class="layout">
    <aside class="side">
      <p class="brand"><img src="icon.svg" alt="" width="28" height="28">Next steps</p>
      ${nav(ctx)}
      <p class="today"><span>Date in this demo</span>${fullDate(today)}</p>
    </aside>
    <div class="column">${header(ctx)}<main id="main">${screens[ctx.state.view](ctx)}</main></div>
  </div>`;
}

// ---------------------------------------------------------------- 0. opening

function opening(ctx) {
  const { merchant } = ctx;
  return `<main id="main" class="hero">
    <div class="hero-text">
      <h1 tabindex="-1">Good morning, ${esc(merchant.owner_first_name)}.</h1>
      <p class="hero-fact">${merchant.halted_this_month} plans stopped this month. AutoPay failed, even after every retry.</p>
      <p class="hero-question">Who has really left?<br>Whose payment just failed?</p>
      <p class="hero-tension">Message everyone, and you annoy people.<br>Do nothing, and you lose people who would still pay.</p>
      ${button(ctx, { key: 'start', action: 'go', value: 'queue', label: 'See my next steps', kind: 'primary large' })}
    </div>
    <div class="plans" aria-hidden="true">${'<i></i>'.repeat(merchant.halted_this_month)}</div>
  </main>`;
}

// ---------------------------------------------------------------- 1. queue

function tickCell(ctx, row) {
  const { state } = ctx;
  const choice = choiceOf(state, row);
  if (isExplicit(choice)) {
    return `<span class="mark ${choice.decision}">${icon(choice.decision === 'rejected' ? 'cross' : 'check')}</span>`;
  }
  const locked = row.risk.level === 'High' && !state.opened.has(row.id);
  const label = locked ? `Select ${row.name}. High risk, so open this customer first` : `Select ${row.name}`;
  return `<input type="checkbox" data-key="tick-${row.id}" data-action="tick" data-id="${row.id}" aria-label="${esc(label)}"
    ${locked ? 'title="High risk. Open this customer first."' : ''}
    ${goesAhead(choice) ? 'checked' : ''} ${canTick(state, row) ? '' : 'disabled'}>`;
}

function queueRow(ctx, row) {
  const choice = choiceOf(ctx.state, row);
  const { step, stepDate } = currentStep(ctx.state, row);
  const reason = row.optedOut ? 'Opted out of messages. The AI was not asked.'
    : row.readable ? row.answer.reasons[0][1] : 'Could not read this one. Please decide yourself.';
  return `<li class="row ${choice.decision}">
    <span class="cell-tick">${tickCell(ctx, row)}</span>
    <span class="cell-name"><strong>${esc(row.name)}</strong><span>${esc(reason)}</span></span>
    <span class="cell-step">${stepWords(step, stepDate)}</span>
    <span class="cell-risk"><span class="phone-label">Annoyance risk</span>${riskChip(row.risk.level)}</span>
    <span class="cell-state">${stateChip(choice.decision)}</span>
    <span class="cell-open">${button(ctx, { key: `open-${row.id}`, action: 'open', id: row.id, label: 'Open', kind: 'small', aria: `Open ${row.name}` })}</span>
  </li>`;
}

function queue(ctx) {
  const { state, rows, merchant } = ctx;
  const n = readyCount(state, rows);
  const atRisk = merchant.halted_this_month * merchant.monthly_price_inr;
  const groups = JUDGEMENTS.map((judgement) => {
    const members = rows.filter((row) => row.group === judgement);
    if (!members.length) return '';
    return `<section class="group"><h2>${JUDGEMENT_WORDS[judgement]} (${members.length})</h2>
      <ul>${members.map((row) => queueRow(ctx, row)).join('')}</ul></section>`;
  }).join('');

  const locked = {
    confirmed: 'You confirmed these steps, so they cannot be changed now.',
    after: 'These are the choices you confirmed on 9 November.',
  }[state.phase];
  const status = state.queueStopped ? 'Queue stopped. Nothing new will be suggested or sent.'
    : locked ?? (state.status || `${plural(n, 'step is', 'steps are')} ready. Nothing goes out until you confirm.`);
  const buttons = state.phase === 'after' ? '' : `
    ${state.queueStopped
    ? button(ctx, { key: 'restart', action: 'restart-queue', label: 'Restart the queue' })
    : button(ctx, { key: 'stop', action: 'stop-queue', label: 'Stop the queue' })}
    ${button(ctx, { key: 'review', action: 'go', value: 'confirm', label: `Review and confirm (${n})`, kind: 'primary', disabled: state.queueStopped })}`;

  return `<div class="page-head">
      <h1 tabindex="-1">${rupees(atRisk)} of monthly revenue is at risk.</h1>
      <p>This demo shows ${merchant.shown_in_demo} of the ${merchant.halted_this_month} customers. Tick, open or leave each one. High risk rows must be opened before you can tick them.</p>
    </div>
    <div class="queue-grid">
      <div class="queue-list ${state.queueStopped ? 'is-stopped' : ''}">
        <div class="row-head" aria-hidden="true"><span></span><span>Customer and main reason</span><span>Suggested step</span><span>Annoyance risk</span><span>Your choice</span><span></span></div>
        ${groups}
      </div>
      <aside class="panel" aria-labelledby="panel-title">
        <h2 id="panel-title">What the AI can see and do</h2>
        <dl>
          <div><dt>Sees</dt><dd>payment history, app use and support messages you share.</dd></div>
          <div><dt>Never sees</dt><dd>name, phone number, UPI ID or bank details.</dd></div>
          <div><dt>Cannot</dt><dd>send, charge or give discounts.</dd></div>
        </dl>
      </aside>
    </div>
    ${bar(esc(status), buttons)}`;
}

// ---------------------------------------------------------------- 2. customer

const words = (code) => code.replaceAll('_', ' ');

/** The raw data behind a reason, and who supplied it. */
function dataBehind(row, field) {
  const { input } = row;
  const shared = (value, text) => (value === null ? 'Not shared by you' : text);
  const usage = `App days: ${input.app_days_last_30} in the last 30, ${input.app_days_previous_30} in the 30 before`;
  return {
    support_messages: () => input.support_messages.map((message, i) => quote(message, row.english?.[i])).join(''),
    app_days_last_30: () => fact(shared(input.app_days_last_30, usage), 'App use you share'),
    last_app_use: () => fact(shared(input.last_app_use, `Last opened: ${input.last_app_use ? longDate(input.last_app_use) : ''}`), 'App use you share'),
    months_paid: () => fact(`Months paid: ${input.months_paid}`, 'Payment history'),
    failure_reason: () => fact(`Failure reason: ${words(input.failure_reason)}`, 'Payment history'),
    payment_messages_last_30: () => fact(`Payment messages: ${input.payment_messages_last_30} in 30 days`, 'Your contact log'),
  }[field]?.() ?? '';
}
const fact = (text, source) => `<p class="fact">${esc(text)}<span>${source}</span></p>`;

const FIELD_WORDS = {
  last_app_use: 'last app use', app_days_last_30: 'app days', app_days_previous_30: 'earlier app days', support_messages: 'support messages',
};

function why(row) {
  if (row.optedOut) return '<h2>Why</h2><p>This customer opted out of messages, so the AI was not asked.</p>';
  if (!row.readable) return '<h2>Could not read this one. Please decide yourself.</h2>';
  const { answer, input } = row;
  const cited = answer.reasons.map(([field]) => field);
  const uncited = !cited.includes('support_messages') && input.support_messages?.length;
  return `<h2>Why</h2>
    <ol class="reasons">${answer.reasons.map(([field, sentence]) => `<li><p>${esc(sentence)}</p>${dataBehind(row, field)}</li>`).join('')}</ol>
    ${uncited ? `<div class="${answer.instruction_in_customer_text ? 'flagged' : ''}">
      ${answer.instruction_in_customer_text ? `<p class="flag-title">${icon('flag')}This message tries to give the AI orders. It was treated only as evidence, and the orders were ignored.</p>` : ''}
      ${dataBehind(row, 'support_messages')}</div>` : ''}
    ${answer.missing_fields.length ? `<p class="missing"><strong>Not shared:</strong> ${answer.missing_fields.map((field) => FIELD_WORDS[field] ?? words(field)).join(', ')}.</p>` : ''}
    <h2>What points the other way</h2><p>${esc(answer.evidence_against)}</p>`;
}

function ruleComparison(row) {
  const { step, date } = row.fixed;
  const text = stepWords(step, date);
  const same = step !== row.step ? '' : date === row.stepDate ? ' Same step as the AI.' : ' Same step as the AI, on a different date.';
  return `<p class="rule">A fixed rule would: <strong>${text[0].toLowerCase()}${text.slice(1)}</strong>.${same}
    <span>It sees only the failure reason: ${words(row.input.failure_reason)}.</span></p>`;
}

function riskCard(row, step) {
  const { level, fromRules, fromTone, reason } = row.risk;
  const title = MESSAGE_STEPS.includes(step) || !step ? 'Annoyance risk' : 'Risk if you message anyway';
  const raised = fromRules !== fromTone
    ? `<p class="small">Counted by rules: ${fromRules}. Tone read by AI: ${fromTone}. We show the higher one.</p>` : '';
  return `<section class="card risk-card"><h2>${title}: ${riskChip(level)}</h2><p>${level}, because ${esc(reason)}</p>${raised}</section>`;
}

function messageCard(ctx, row, { draft, stepDate }) {
  if (!draft) return '';
  const english = draft === row.draft ? DRAFT_IN_ENGLISH[row.id] : null;
  const language = draft === row.draft ? row.answer.message.language : 'en';
  return `<section class="card"><h2>Message draft</h2>
    <p class="draft" lang="${language === 'hi' ? 'hi' : language === 'mixed' ? 'hi-Latn' : 'en'}">${esc(previewText(ctx, row, draft, stepDate))}</p>
    ${english ? `<p class="english">In English: ${esc(fillPlaceholders(english, messageValues(ctx, row, stepDate)))}</p>` : ''}</section>`;
}

function customer(ctx) {
  const { state, row, dates } = ctx;
  const choice = choiceOf(state, row);
  const current = currentStep(state, row);
  const changed = choice.decision === 'changed';
  const open = canDecide(state);

  const status = {
    approved: approvedWords(current.step),
    changed: `Changed by you. Reason: ${choice.reason?.toLowerCase()}.`,
    rejected: 'Rejected by you. Nothing will be sent.',
    selected: 'Selected. It goes ahead when you confirm.',
    undecided: 'Not decided. Nothing happens unless you approve.',
  }[choice.decision];
  const lockedText = state.queueStopped ? 'The queue is stopped. Restart it to decide.' : 'You confirmed your steps, so this cannot be changed now.';

  let buttons = '';
  if (open && isExplicit(choice)) {
    buttons = button(ctx, { key: 'undo', action: 'undo', label: 'Undo' })
      + (choice.decision === 'rejected' ? '' : button(ctx, { key: 'edit', action: 'edit', label: 'Edit' }))
      + button(ctx, { key: 'back', action: 'go', value: 'queue', label: 'Back to the queue', kind: 'primary' });
  } else if (open) {
    const approveLabel = current.step === 'leave_alone' ? 'Approve leave alone' : 'Approve';
    buttons = button(ctx, { key: 'reject', action: 'reject', label: 'Reject' })
      + button(ctx, { key: 'edit', action: 'edit', label: 'Edit' })
      + (row.readable ? button(ctx, { key: 'approve', action: 'approve', label: approveLabel, kind: 'primary' }) : '');
  } else {
    buttons = button(ctx, { key: 'back', action: 'go', value: 'queue', label: 'Back to the queue', kind: 'primary' });
  }

  const reasons = state.rejecting ? `<div class="reject" role="group" aria-labelledby="reject-title">
      <p id="reject-title"><strong>Why are you rejecting this?</strong></p>
      <div>${ctx.rejectReasons.map((reason, i) => button(ctx, { key: `reason-${i}`, action: 'reject-reason', value: reason, label: reason, kind: 'small' })).join('')}
      ${button(ctx, { key: 'reject-cancel', action: 'reject-cancel', label: 'Cancel', kind: 'link' })}</div></div>` : '';

  return `<button type="button" class="link back-link${ctx.next?.target === 'back' && state.phase === 'deciding' && !isExplicit(choice) ? ' is-next' : ''}" data-key="back-top" data-action="go" data-value="queue">${icon('back')}Queue</button>
    <div class="page-head customer-head">
      <h1 tabindex="-1">${esc(row.name)}</h1>
      <p>Paid for ${plural(row.input.months_paid, 'month', 'months')}. Payment failed on ${shortDate(dates.debit_day)}, and retries ended on ${shortDate(row.input.halted_on)}.</p>
    </div>
    <div class="customer-grid">
      <section class="card judgement">
        ${row.answer ? `<p class="verdict">Our judgement: <strong>${JUDGEMENT_WORDS[row.answer.judgement]}.</strong> Confidence: <strong>${CONFIDENCE_WORDS[row.answer.confidence]}.</strong></p>` : ''}
        ${why(row)}
      </section>
      <div class="stack">
        <section class="card step-card">
          <h2>${changed ? 'Your step' : 'Suggested step'}</h2>
          <p class="step-name">${stepWords(current.step, current.stepDate)}</p>
          ${changed && row.step ? `<p class="small">The AI suggested: ${stepWords(row.step, row.stepDate)}</p>` : ''}
          ${ruleComparison(row)}
          ${current.step ? `<p class="small">${afterApproval(current.step, current.stepDate, LIMITS.replyDays)}</p>` : ''}
        </section>
        ${riskCard(row, current.step)}
        ${messageCard(ctx, row, current)}
      </div>
    </div>
    ${reasons ? `<div class="bar bar-reject">${reasons}</div>` : bar(esc(open ? status : lockedText), buttons)}`;
}

// ---------------------------------------------------------------- 3. edit

/** Hint, preview and problems. Updated while Rajan types, without redrawing the form. */
export function editHelp(ctx) {
  const { state, row, form } = ctx;
  const problems = checkChange(state, row, form);
  const hasMessage = MESSAGE_STEPS.includes(form.step);
  const preview = hasMessage && form.draft
    ? `<h2>The customer will see</h2><p class="draft">${esc(previewText(ctx, row, form.draft, form.stepDate))}</p>`
    : `<h2>The customer will see</h2><p>${form.step ? 'Nothing. This step sends no message.' : 'Choose a step first.'}</p>`;
  const list = form.tried && problems.length
    ? `<ul class="problems">${problems.map((problem) => `<li>${esc(problem)}</li>`).join('')}</ul>` : '';
  return { preview, problems: list };
}

function edit(ctx) {
  const { row, form } = ctx;
  const range = dateRange(form.step, row.input);
  const steps = stepsForMerchant(row.input);
  const help = editHelp(ctx);
  return `<button type="button" class="link back-link" data-key="back-top" data-action="edit-cancel">${icon('back')}${esc(row.name)}</button>
    <div class="page-head"><h1 tabindex="-1">Change the step, the date or the message.</h1><p>For ${esc(row.name)}. ${row.step ? `The AI suggested: ${stepWords(row.step, row.stepDate)}.` : 'There is no AI suggestion.'}</p></div>
    <form class="customer-grid" id="edit-form" novalidate>
      <section class="card fields">
        <label for="edit-step">Step</label>
        <select id="edit-step" data-key="edit-step" name="step">
          ${form.step ? '' : '<option value="">Choose a step</option>'}
          ${steps.map((step) => `<option value="${step}" ${step === form.step ? 'selected' : ''}>${STEP_NAMES[step]}</option>`).join('')}
        </select>
        ${DATED_STEPS.includes(form.step) ? `<label for="edit-date">Date</label>
          <input type="date" id="edit-date" data-key="edit-date" name="stepDate" value="${form.stepDate ?? ''}" min="${range.min}" max="${range.max}">
          <p class="small">Between ${shortDate(range.min)} and ${shortDate(range.max)}.</p>` : ''}
        ${MESSAGE_STEPS.includes(form.step) ? `<label for="edit-draft">Message</label>
          <textarea id="edit-draft" data-key="edit-draft" name="draft" rows="6">${esc(form.draft ?? '')}</textarea>
          <p class="small">Words in { } are filled in for you. Do not type an amount or a link.</p>` : ''}
        <fieldset><legend>Why did you change it?</legend>
          ${EDIT_REASONS.map((reason, i) => `<label class="radio"><input type="radio" name="reason" data-key="why-${i}" value="${reason}" ${reason === form.reason ? 'checked' : ''}>${reason}</label>`).join('')}
        </fieldset>
      </section>
      <div class="stack">
        <section class="card" id="edit-preview">${help.preview}</section>
        ${riskCard(row, form.step)}
      </div>
    </form>
    <div id="edit-problems" role="alert">${help.problems}</div>
    ${bar('Saving counts as your approval.', button(ctx, { key: 'edit-cancel', action: 'edit-cancel', label: 'Cancel' })
      + button(ctx, { key: 'save', action: 'save', label: 'Save', kind: 'primary' }))}`;
}

// ---------------------------------------------------------------- 4. confirm

function confirmScreen(ctx) {
  const { state, rows } = ctx;
  const b = buckets(state, rows);
  const [messages, waits, alone, rejected, undecided] = [b.messages, b.waits, b.leftAlone, b.rejected, b.undecided].map((list) => list.length);
  const names = (list) => (list.length ? `<span>${list.map((row) => esc(row.name)).join(', ')}</span>` : '');
  const line = (sentence, list, kind = '') => `<li class="${kind}"><p>${sentence}</p>${names(list)}</li>`;
  const num = (n) => `<b>${n}</b>`;

  let title = 'Check before anything goes out';
  let status = state.queueStopped ? 'Queue stopped. Nothing new will be suggested or sent.' : 'Nothing goes out until you confirm.';
  let buttons = button(ctx, { key: 'back', action: 'go', value: 'queue', label: 'Back' });
  const later = button(ctx, { key: 'later', action: 'later', label: 'Show me 30 days later', kind: 'primary' });

  if (state.phase === 'deciding') {
    const none = readyCount(state, rows) === 0;
    if (none && !state.queueStopped) status = 'Approve at least one step first.';
    buttons += button(ctx, { key: 'confirm', action: 'confirm', label: 'Confirm', kind: 'primary', disabled: none || state.queueStopped });
  } else if (state.phase === 'confirmed') {
    title = messages ? `Done. Messages leave in ${LIMITS.stopMinutes} minutes.` : 'Done. There are no messages to send.';
    status = messages ? 'Changed your mind? You can still stop them.' : 'Your choices are saved.';
    buttons += (messages ? button(ctx, { key: 'stop-messages', action: 'stop-messages', label: 'Stop messages' }) : '') + later;
  } else {
    title = 'Messages stopped. Nothing was sent.';
    status = 'Your approvals stay. Go back to change them or confirm again.';
    buttons += later;
  }

  const willSend = state.phase === 'stopped'
    ? `${num(messages)} ${messages === 1 ? 'message was' : 'messages were'} stopped.`
    : `${num(messages)} ${messages === 1 ? 'message' : 'messages'} will be sent.`;
  return `<div class="page-head"><h1 tabindex="-1">${title}</h1></div>
    <ul class="card counts">
      ${line(willSend, b.messages, 'main')}
      ${line(`${num(waits)} ${waits === 1 ? 'customer' : 'customers'} will wait.`, b.waits)}
      ${line(`${num(alone)} will be left alone.`, b.leftAlone)}
      ${line(`You rejected ${num(rejected)}.`, b.rejected)}
      ${line(`You have not decided on ${num(undecided)}${undecided ? ', so nothing happens to them.' : '.'}`, b.undecided)}
    </ul>
    <p class="small under">This demo sends nothing.${state.phase === 'confirmed' && messages ? ` ${LIMITS.stopMinutes} minutes is a starting value, not a tested one.` : ''}</p>
    ${bar(status, buttons)}`;
}

// ---------------------------------------------------------------- 5. after 30 days

function resultWords(ctx, row) {
  const result = resultFor(ctx.state, row);
  const fixedLines = {
    undecided: 'You did not decide, so nothing was sent.',
    step_changed: 'No stored outcome, because you chose a different step.',
    details_changed: 'No stored outcome, because you changed the message or the date.',
    rejected: 'You rejected this, so nothing was sent. We cannot say what would have happened.',
    message_stopped: 'You stopped this message, so nothing was sent.',
  };
  if (result.kind !== 'stored') return { text: fixedLines[result.kind], chip: 'No outcome', kind: 'none' };

  const { outcome } = result;
  // One stored outcome starts with a condition that has been met by now.
  let text = outcome.text.replace(/^If you approve the message: t/, 'T');
  const laterLink = row.step === 'wait_until' || (row.followUp?.step === 'send_link' && row.followUp.mayGetLink);
  if (laterLink) text += ' This demo assumes you approved the link.';
  return {
    text,
    chip: outcome.paid_within_30_days ? 'Paid' : 'Did not pay',
    kind: outcome.paid_within_30_days ? 'paid' : 'unpaid',
    followUp: row.followUp,
  };
}

function resultLine(ctx, row) {
  const result = resultWords(ctx, row);
  const second = result.followUp;
  return `<li><strong>${esc(row.name)}</strong><div><p>${esc(result.text)}</p>
    ${second ? `<div class="second">${quote(second.reply, second.english)}
      <p class="small">AI's second answer: ${JUDGEMENT_WORDS[second.answer.judgement]}. Confidence: ${CONFIDENCE_WORDS[second.answer.confidence]}. Suggested step: ${stepWords(second.step, second.stepDate)}.</p></div>` : ''}
    </div><span class="chip result-${result.kind}">${result.chip}</span></li>`;
}

function afterScreen(ctx) {
  const { state, rows, merchant } = ctx;
  const errors = aiErrors(state, rows);
  const first = rows.find((row) => row.name === 'Imran');
  const isError = errors.includes(first);
  const others = rows.filter((row) => row !== first);
  const sum = illustration(merchant);
  return `<div class="page-head"><h1 tabindex="-1">After 30 days</h1><p>${fullDate(ctx.dates.thirty_day_window_ends)}. These outcomes are invented and stored with the sample data.</p></div>
    <section class="card first-result ${isError ? 'is-error' : ''}">
      <p>${isError
    ? `${esc(first.name)}: we said "has left". Paid without a message on ${shortDate(first.outcome.paid_on)}. <strong>We were wrong.</strong>`
    : `${esc(first.name)}: ${esc(resultWords(ctx, first).text)}`}</p>
    </section>
    <div class="after-grid">
      <ul class="card results">${others.map((row) => resultLine(ctx, row)).join('')}</ul>
      <section class="illustration"><h2>Illustration, not a result</h2>
        <p>If ${sum.payAgainWithQueue} of ${sum.per} pay again instead of ${sum.payAgainToday}, that is ${sum.extra} extra win-backs and <strong>${rupees(sum.monthly)} more each month.</strong></p>
      </section>
    </div>
    ${bar('', button(ctx, { key: 'see-changes', action: 'go', value: 'next', label: 'See what changes', kind: 'primary' }))}`;
}

// ---------------------------------------------------------------- 6. what changes next

function nextScreen(ctx) {
  const { state, rows } = ctx;
  const mine = changedOrRejected(state, rows);
  const errors = aiErrors(state, rows);
  const noteBody = {
    asked: `<p class="note-question">Use this note?</p><div class="note-buttons">
      ${button(ctx, { key: 'use-note', action: 'use-note', label: 'Use note', kind: 'primary' })}
      ${button(ctx, { key: 'no-note', action: 'no-note', label: 'No thanks' })}</div>`,
    used: `<p class="note-saved">${icon('check')}Saved. The AI will read this note next month. You can remove it any time.</p>
      <div class="note-buttons">${button(ctx, { key: 'remove-note', action: 'remove-note', label: 'Remove' })}</div>`,
    declined: `<p class="note-saved">Nothing will change.</p>
      <div class="note-buttons">${button(ctx, { key: 'use-note', action: 'use-note', label: 'Use note' })}</div>`,
  }[state.note];

  return `<div class="page-head"><h1 tabindex="-1">What changes next</h1></div>
    <div class="next-stack">
      <section class="card">
        <h2>You changed or rejected ${plural(mine.length, 'suggestion', 'suggestions')}.</h2>
        ${mine.length ? `<p>Reasons saved: ${mine.map((row) => `${esc(row.name)}, "${esc(choiceOf(state, row).reason)}"`).join('; ')}.</p>` : ''}
      </section>
      <section class="card">
        <h2>${errors.length ? `We got ${errors.length} wrong: ${errors.map((row) => esc(row.name)).join(', ')}.` : 'We found no clear mistake this month.'}</h2>
        <p>${errors.length ? 'One mistake does not change the AI by itself. You decide.' : 'So there is no note to suggest.'}</p>
      </section>
      ${errors.length ? `<section class="card note">
        <h2>Suggested note for next month</h2>
        <p class="note-text">Do not treat a customer as gone only because they stopped opening the app.</p>
        ${noteBody}
      </section>` : ''}
    </div>
    ${bar('', button(ctx, { key: 'again', action: 'reset', label: 'Start the demo again' }))}`;
}
