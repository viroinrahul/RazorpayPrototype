// One function per screen. Each returns HTML for the current state.
// Nothing here changes the state; that happens in app.js.

import {
  DATED_STEPS, JUDGEMENTS, LIMITS, MESSAGE_STEPS, dateRange, fillMessage, fillPlaceholders, stepsForMerchant,
} from './rules.js';
import {
  aiErrors, buckets, canDecide, canTick, changedOrRejected, checkChange, choiceOf, currentStep,
  goesAhead, illustration, isExplicit, noteStatus, readyCount, resultFor, suggestedNotes,
} from './state.js';
import {
  CONFIDENCE_WORDS, DECISION_WORDS, DRAFT_IN_ENGLISH, JUDGEMENT_WORDS, STEP_NAMES,
  afterApproval, approvedWords, esc, fullDate, longDate, plural, rupees, shortDate, stepWords,
} from './text.js';
import { GUIDE_STEPS } from './guide.js';
import { STEP_ICONS, icon } from './icons.js';

export const EDIT_REASONS = ['Wrong judgement', 'Wrong step', 'Wrong wording', 'I know something else'];

// ---------------------------------------------------------------- small pieces

function button(ctx, { key, action, label, kind = '', id = '', disabled = false, value = '', aria = '' }) {
  const next = ctx.next?.target === key ? ' is-next' : '';
  return `<button type="button" class="button ${kind}${next}" data-key="${key}" data-action="${action}"
    data-id="${id}" data-value="${esc(value)}" ${aria ? `aria-label="${esc(aria)}"` : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;
}

const avatar = (row, size = '') => `<span class="avatar ${size}" aria-hidden="true">${esc(row.name[0])}</span>`;
const disc = (name, kind = '') => `<span class="disc ${kind}">${icon(name)}</span>`;
const riskChip = (level) => `<span class="chip risk-${level.toLowerCase()}"><span class="visually-hidden">Annoyance risk: </span>${level}</span>`;
const bar = (left, right) => `<div class="bar"><p class="bar-status">${left}</p><div class="bar-buttons">${right}</div></div>`;
const languageTag = (language) => ({ hi: 'hi', mixed: 'hi-Latn' }[language] ?? 'en');

/** Controls that a real product would not have. They always carry the word "Demo". */
const demoButton = (ctx, options) => button(ctx, { ...options, kind: 'demo', label: `<b>Demo</b>${options.label}` });

const quote = (message, english) => `<blockquote>
    <p lang="${languageTag(message.language)}">${esc(message.text)}</p>
    ${english ? `<p class="english">${esc(english)}</p>` : ''}
    <footer>${shortDate(message.date)}</footer>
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

export function canVisit(state, view) {
  if (view === 'review') return state.phase !== 'after';
  if (view === 'results' || view === 'learning') return state.phase === 'after';
  return true;
}

function nav(ctx) {
  const items = [
    ['home', 'Home', 'home', ['home']],
    ['queue', 'Next steps', 'list', ['queue', 'customer', 'edit']],
    ['review', 'Review', 'send', ['review']],
    ['results', 'Results', 'chart', ['results']],
    ['learning', 'Learning', 'bulb', ['learning']],
  ];
  return `<nav aria-label="Main">${items.map(([view, label, iconName, views]) => {
    const next = ctx.next?.target === `nav-${view}` ? ' is-next' : '';
    return `<button type="button" class="nav-item${next}" data-key="nav-${view}" data-action="go" data-value="${view}"
      ${views.includes(ctx.state.view) ? 'aria-current="page"' : ''} ${canVisit(ctx.state, view) ? '' : 'disabled'}>${icon(iconName)}<span>${label}</span></button>`;
  }).join('')}</nav>`;
}

function guide(ctx) {
  if (!ctx.next) return '';
  return `<div class="guide"><p><b>${ctx.next.step}/${GUIDE_STEPS}</b> ${esc(ctx.next.hint)}</p>
    <button type="button" data-key="skip" data-action="skip-guide" aria-label="Skip the guide">Skip</button></div>`;
}

export function render(ctx) {
  const screens = { home, queue, customer, edit, review, results, learning };
  const { merchant, state, dates } = ctx;
  const today = state.phase === 'after' ? dates.thirty_day_window_ends : dates.queue_opened;
  return `<div class="layout">
    <aside class="side" aria-label="Shop and menu">
      <p class="shop"><img src="icon.svg" alt="" width="36" height="36"><span><b>${esc(merchant.name)}</b><span>${esc(merchant.owner_first_name)}, owner</span></span></p>
      ${nav(ctx)}
    </aside>
    <div class="column">
      <header class="top">
        <p class="today">${fullDate(today)}</p>
        ${guide(ctx)}
        <button type="button" class="demo-label" data-key="about" data-action="about">${icon('info')}Concept demo, sample data</button>
      </header>
      <main id="main" class="view-${state.view}">${screens[state.view](ctx)}</main>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- 0. home

function home(ctx) {
  const { merchant, state } = ctx;
  const after = state.phase === 'after';
  return `<section class="hero">
    <div>
      <h1 tabindex="-1">Good morning, ${esc(merchant.owner_first_name)}.</h1>
      <p class="hero-number">${merchant.halted_this_month}</p>
      <p class="hero-fact">plans stopped this month, even after every retry.</p>
      <p class="hero-question">Who has really left?<br>Whose payment just failed?</p>
      ${button(ctx, { key: 'start', action: 'go', value: after ? 'results' : 'queue', label: `${after ? 'See results' : 'See my next steps'}${icon('next')}`, kind: 'primary large' })}
    </div>
    <div class="plans" aria-hidden="true">${'<i></i>'.repeat(merchant.halted_this_month)}</div>
  </section>`;
}

// ---------------------------------------------------------------- 1. next steps

const GROUP_KIND = { still_wants_it: 'blue', not_sure: 'amber', has_left: 'grey' };

function tickCell(ctx, row) {
  const { state } = ctx;
  const choice = choiceOf(state, row);
  if (isExplicit(choice)) {
    return `<span class="mark ${choice.decision}">${icon(choice.decision === 'rejected' ? 'cross' : 'check')}</span>`;
  }
  if (row.risk.level === 'High' && !state.opened.has(row.id)) {
    return `<span class="locked" title="High risk. Open to decide.">${icon('lock')}<span class="visually-hidden">High risk. Open to decide.</span></span>`;
  }
  return `<input type="checkbox" data-key="tick-${row.id}" data-action="tick" data-id="${row.id}" aria-label="Select ${esc(row.name)}"
    ${goesAhead(choice) ? 'checked' : ''} ${canTick(state, row) ? '' : 'disabled'}>`;
}

function queueRow(ctx, row) {
  const choice = choiceOf(ctx.state, row);
  const { step, stepDate } = currentStep(ctx.state, row);
  const reason = row.optedOut ? 'Opted out of messages.'
    : row.readable ? row.answer.reasons[0][1] : 'Could not read this one. Please decide yourself.';
  const flagged = row.answer?.instruction_in_customer_text
    ? `<span class="row-flag" title="Unusual message. Open to check.">${icon('flag')}<span class="visually-hidden">Unusual message. Open to check.</span></span>` : '';
  const state = isExplicit(choice) ? '' : 'visually-hidden';
  return `<li class="row ${choice.decision}" data-open="${row.id}">
    <span class="cell-tick">${tickCell(ctx, row)}</span>
    <span class="cell-name">${avatar(row)}<span><b>${esc(row.name)}${flagged}</b><span>${esc(reason)}</span></span></span>
    <span class="cell-step">${icon(STEP_ICONS[step] ?? 'undecided')}${stepWords(step, stepDate)}</span>
    <span class="cell-risk">${riskChip(row.risk.level)}</span>
    <span class="cell-state"><span class="${state} state-${choice.decision}">${DECISION_WORDS[choice.decision]}</span></span>
    <span class="cell-open">${button(ctx, { key: `open-${row.id}`, action: 'open', id: row.id, label: icon('next'), kind: 'round', aria: `Open ${row.name}` })}</span>
  </li>`;
}

function aiPanel() {
  const line = (name, title, text) => `<li>${icon(name)}<p><b>${title}</b> ${text}</p></li>`;
  return `<aside class="ai-panel" aria-labelledby="ai-title"><h2 id="ai-title">What the AI can see and do</h2><ul>
    ${line('eye', 'Sees', 'payments, app use and the messages you share')}
    ${line('hidden', 'Never sees', 'names, phone numbers, UPI IDs or bank details')}
    ${line('lock', 'Cannot', 'send, charge or give discounts')}
  </ul></aside>`;
}

function queue(ctx) {
  const { state, rows, merchant } = ctx;
  const n = readyCount(state, rows);
  const after = state.phase === 'after';
  const groups = JUDGEMENTS.map((judgement) => {
    const members = rows.filter((row) => row.group === judgement);
    if (!members.length) return '';
    return `<section class="group"><h2><i class="dot ${GROUP_KIND[judgement]}"></i>${JUDGEMENT_WORDS[judgement]}<span>${members.length}</span></h2>
      <ul>${members.map((row) => queueRow(ctx, row)).join('')}</ul></section>`;
  }).join('');

  const headButton = after ? '' : state.queueStopped
    ? button(ctx, { key: 'restart', action: 'restart-queue', label: `${icon('play')}Restart the queue` })
    : button(ctx, { key: 'stop', action: 'stop-queue', label: `${icon('pause')}Stop the queue`, kind: 'quiet' });
  const status = {
    confirmed: 'Confirmed. Go to Review to stop the messages.',
    after: `Confirmed on ${longDate(ctx.dates.queue_opened)}`,
  }[state.phase] ?? (state.status || `${plural(n, 'step', 'steps')} ready`);
  const reviewButton = after ? '' : button(ctx, {
    key: 'review', action: 'go', value: 'review', label: `Review and confirm<span class="count">${n}</span>`, kind: 'primary', disabled: state.queueStopped,
  });

  return `<div class="page-head">
      <div><h1 tabindex="-1">Next steps</h1>
      <p><b>${rupees(merchant.halted_this_month * merchant.monthly_price_inr)}</b> a month at risk<span class="sep">Showing ${merchant.shown_in_demo} of ${merchant.halted_this_month} customers</span></p></div>
      ${headButton}
    </div>
    ${state.queueStopped ? `<p class="notice">${icon('pause')}Queue stopped. Nothing will be suggested or sent.</p>` : ''}
    <div class="queue-grid">
      <div class="${state.queueStopped ? 'is-stopped' : ''}">
        <div class="row-head" aria-hidden="true"><span></span><span>Customer</span><span>Suggested step</span><span>Annoyance risk</span></div>
        ${groups}
      </div>
      ${aiPanel()}
    </div>
    ${bar(state.queueStopped ? '' : esc(status), reviewButton)}`;
}

// ---------------------------------------------------------------- 2. customer

const words = (code) => code.replaceAll('_', ' ');

function usageBars(now, before) {
  const line = (label, days) => `<div><span>${label}</span><i><i style="width:${(days / 30) * 100}%"></i></i><b>${plural(days, 'day', 'days')}</b></div>`;
  return `<div class="usage">${line('Last 30 days', now)}${line('30 days before', before)}</div>`;
}

/** The data behind one reason, where the sentence does not already say it all. */
function dataBehind(row, field) {
  const { input } = row;
  const show = {
    support_messages: () => input.support_messages.map((message, i) => quote(message, row.english?.[i])).join(''),
    app_days_last_30: () => usageBars(input.app_days_last_30, input.app_days_previous_30),
    failure_reason: () => `<p class="fact">Failure reason: ${esc(words(input.failure_reason))}</p>`,
  }[field];
  return show && input[field] !== null ? show() : '';
}

const FIELD_ICONS = {
  support_messages: 'ask', app_days_last_30: 'chart', last_app_use: 'clock', payment_messages_last_30: 'send', failure_reason: 'warning', months_paid: 'check',
};
const FIELD_WORDS = {
  last_app_use: 'last app use', app_days_last_30: 'app days', app_days_previous_30: null, support_messages: 'support messages',
};

function why(row) {
  if (row.optedOut) return '<p>This customer opted out of messages.</p>';
  if (!row.readable) return '<p class="verdict">Could not read this one. Please decide yourself.</p>';
  const { answer, input } = row;
  const bars = { high: 3, medium: 2, low: 1 }[answer.confidence];
  const cited = answer.reasons.map(([field]) => field);
  const uncited = !cited.includes('support_messages') && input.support_messages?.length;
  const missing = answer.missing_fields.map((field) => (field in FIELD_WORDS ? FIELD_WORDS[field] : words(field))).filter(Boolean);
  return `<div class="verdict-row">
      <h2 class="verdict"><i class="dot ${GROUP_KIND[answer.judgement]}"></i><span class="visually-hidden">AI judgement: </span>${JUDGEMENT_WORDS[answer.judgement]}</h2>
      <p class="confidence"><span class="signal" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= bars ? 'on' : ''}"></i>`).join('')}</span>${CONFIDENCE_WORDS[answer.confidence]} confidence</p>
    </div>
    <ul class="reasons">${answer.reasons.map(([field, sentence]) => `<li>${icon(FIELD_ICONS[field] ?? 'check')}<div><p>${esc(sentence)}</p>${dataBehind(row, field)}</div></li>`).join('')}
      ${uncited ? `<li class="${answer.instruction_in_customer_text ? 'flagged' : ''}">${icon('flag')}<div>
        <p>${answer.instruction_in_customer_text ? 'This message gives the AI orders. They were ignored.' : 'Customer\'s message'}</p>${dataBehind(row, 'support_messages')}</div></li>` : ''}
      ${missing.length ? `<li>${icon('hidden')}<div><p>Not shared: ${missing.join(', ')}</p></div></li>` : ''}
    </ul>
    <div class="other-side"><h3>Points the other way</h3><p>${esc(answer.evidence_against)}</p></div>`;
}

function ruleLine(row) {
  const { step, date } = row.fixed;
  const text = stepWords(step, date);
  const same = step === row.step && date === row.stepDate;
  return `<p class="rule">${icon('rule')}<span>A fixed rule would ${same ? 'do the same' : `<b>${text[0].toLowerCase()}${text.slice(1)}</b>`}</span></p>`;
}

function riskLine(row, step) {
  const { level, fromRules, fromTone, reason } = row.risk;
  const title = MESSAGE_STEPS.includes(step) || !step ? 'Annoyance risk' : 'Risk if you message anyway';
  const raised = fromTone !== fromRules && fromTone === level ? ` Raised from ${fromRules} because of the tone.` : '';
  const text = reason.replace('; ', ', ');
  return `<section class="risk"><h3>${title}${riskChip(level)}</h3><p>${esc(text)}${raised}</p></section>`;
}

function messagePreview(ctx, row, { draft, stepDate }) {
  if (!draft) return '';
  const isStored = draft === row.draft;
  const english = isStored ? DRAFT_IN_ENGLISH[row.id] : null;
  return `<div class="phone"><p class="draft" lang="${isStored ? languageTag(row.answer.message.language) : 'en'}">${esc(previewText(ctx, row, draft, stepDate))}</p>
    ${english ? `<p class="english">${esc(fillPlaceholders(english, messageValues(ctx, row, stepDate)))}</p>` : ''}</div>`;
}

function customer(ctx) {
  const { state, row, merchant } = ctx;
  const choice = choiceOf(state, row);
  const current = currentStep(state, row);
  const changed = choice.decision === 'changed';
  const open = canDecide(state);

  const status = {
    approved: approvedWords(current.step),
    changed: 'Changed and approved.',
    rejected: 'Rejected. Nothing will be sent.',
    selected: 'Selected',
    undecided: 'Not decided',
  }[choice.decision];
  const statusIcon = { approved: 'check', changed: 'check', rejected: 'cross' }[choice.decision];
  const lockedText = state.queueStopped ? 'Queue stopped. Restart it to decide.' : DECISION_WORDS[choice.decision];
  const back = button(ctx, { key: 'back', action: 'go', value: 'queue', label: 'Back to Next steps', kind: 'primary' });

  let buttons = back;
  if (open && isExplicit(choice)) {
    buttons = button(ctx, { key: 'undo', action: 'undo', label: 'Undo' })
      + (choice.decision === 'rejected' ? '' : button(ctx, { key: 'edit', action: 'edit', label: 'Edit' })) + back;
  } else if (open) {
    buttons = button(ctx, { key: 'reject', action: 'reject', label: 'Reject' })
      + button(ctx, { key: 'edit', action: 'edit', label: 'Edit' })
      + (row.readable ? button(ctx, { key: 'approve', action: 'approve', label: 'Approve', kind: 'primary wide' }) : '');
  }

  const footer = state.rejecting ? `<div class="bar reject" role="group" aria-labelledby="reject-title">
      <p id="reject-title" class="bar-status">Why reject?</p>
      <div class="bar-buttons">${ctx.rejectReasons.map((reason, i) => button(ctx, { key: `reason-${i}`, action: 'reject-reason', value: reason, label: reason, kind: 'pill' })).join('')}
      ${button(ctx, { key: 'reject-cancel', action: 'reject-cancel', label: 'Cancel', kind: 'quiet' })}</div></div>`
    : bar(`${open && statusIcon ? `<span class="mark ${choice.decision}">${icon(statusIcon)}</span>` : ''}${esc(open ? status : lockedText)}`, buttons);

  const backNext = ctx.next?.target === 'back' && open && !isExplicit(choice) ? ' is-next' : '';
  return `<div class="page-head person">
      <button type="button" class="button round${backNext}" data-key="back-top" data-action="go" data-value="queue" aria-label="Back to Next steps">${icon('back')}</button>
      ${avatar(row, 'big')}
      <div><h1 tabindex="-1">${esc(row.name)}</h1>
      <p>${rupees(merchant.monthly_price_inr)} a month<span class="sep">Paid for ${plural(row.input.months_paid, 'month', 'months')}</span><span class="sep">Stopped ${shortDate(row.input.halted_on)}</span></p></div>
    </div>
    <div class="customer-grid">
      <section class="card step-card">
        <p class="card-label">${icon(changed ? 'check' : 'spark')}${changed ? 'Your step' : 'Suggested step'}</p>
        <div class="step-title">${disc(STEP_ICONS[current.step] ?? 'undecided')}<div><h2>${stepWords(current.step, current.stepDate)}</h2>
          <p>${afterApproval(current.step, current.stepDate, LIMITS.replyDays) ?? ''}</p></div></div>
        ${messagePreview(ctx, row, current)}
        ${ruleLine(row)}
        ${riskLine(row, current.step)}
      </section>
      <section class="card"><p class="card-label">Why</p>${why(row)}</section>
    </div>
    ${footer}`;
}

// ---------------------------------------------------------------- 3. edit

/** Preview and problems. Updated while Rajan types, without redrawing the form. */
export function editHelp(ctx) {
  const { state, row, form } = ctx;
  const problems = checkChange(state, row, form);
  const preview = MESSAGE_STEPS.includes(form.step) && form.draft
    ? `<div class="phone"><p class="draft">${esc(previewText(ctx, row, form.draft, form.stepDate))}</p></div>`
    : `<p class="empty">${icon('mute')}${form.step ? 'No message' : 'Choose a step first'}</p>`;
  const list = form.tried && problems.length
    ? `<ul class="problems">${problems.map((problem) => `<li>${esc(problem)}</li>`).join('')}</ul>` : '';
  return { preview, problems: list };
}

function edit(ctx) {
  const { row, form } = ctx;
  const range = dateRange(form.step, row.input);
  const help = editHelp(ctx);
  return `<div class="page-head person">
      <button type="button" class="button round" data-key="back-top" data-action="edit-cancel" aria-label="Back to ${esc(row.name)}">${icon('back')}</button>
      ${avatar(row, 'big')}
      <div><h1 tabindex="-1">Edit ${esc(row.name)}'s step</h1><p>${row.step ? `AI suggested: ${stepWords(row.step, row.stepDate)}` : 'No AI suggestion'}</p></div>
    </div>
    <form class="customer-grid" id="edit-form" novalidate>
      <section class="card fields">
        <label for="edit-step">Step</label>
        <select id="edit-step" data-key="edit-step" name="step">
          ${form.step ? '' : '<option value="">Choose a step</option>'}
          ${stepsForMerchant(row.input).map((step) => `<option value="${step}" ${step === form.step ? 'selected' : ''}>${STEP_NAMES[step]}</option>`).join('')}
        </select>
        ${DATED_STEPS.includes(form.step) ? `<label for="edit-date">Date</label>
          <input type="date" id="edit-date" data-key="edit-date" name="stepDate" value="${form.stepDate ?? ''}" min="${range.min}" max="${range.max}" aria-describedby="date-help">
          <p class="help" id="date-help">${shortDate(range.min)} to ${shortDate(range.max)}</p>` : ''}
        ${MESSAGE_STEPS.includes(form.step) ? `<label for="edit-draft">Message</label>
          <textarea id="edit-draft" data-key="edit-draft" name="draft" rows="5" aria-describedby="draft-help">${esc(form.draft ?? '')}</textarea>
          <p class="help" id="draft-help">Words in { } fill in on their own.</p>` : ''}
        <fieldset><legend>Why the change?</legend>
          <div class="pills">${EDIT_REASONS.map((reason, i) => `<label class="pill-choice"><input type="radio" name="reason" data-key="why-${i}" value="${reason}" ${reason === form.reason ? 'checked' : ''}><span>${reason}</span></label>`).join('')}</div>
        </fieldset>
        <div id="edit-problems" role="alert">${help.problems}</div>
      </section>
      <section class="card"><h2 class="card-label">Preview</h2><div id="edit-preview">${help.preview}</div>${riskLine(row, form.step)}</section>
    </form>
    ${bar('', button(ctx, { key: 'edit-cancel', action: 'edit-cancel', label: 'Cancel' })
      + button(ctx, { key: 'save', action: 'save', label: 'Save and approve', kind: 'primary' }))}`;
}

// ---------------------------------------------------------------- 4. review

function review(ctx) {
  const { state, rows } = ctx;
  const b = buckets(state, rows);
  const messages = b.messages.length;
  const none = readyCount(state, rows) === 0;
  const stopped = state.phase === 'stopped';

  const line = (iconName, kind, list, label, note = '') => `<li class="${list.length ? '' : 'is-empty'}">${disc(iconName, kind)}
    <p><b>${list.length}</b> ${label}${note && list.length ? `<span>${note}</span>` : ''}</p>
    <span class="people">${list.map((row) => `<span>${avatar(row, 'small')}${esc(row.name)}</span>`).join('')}</span></li>`;

  const back = button(ctx, { key: 'back', action: 'go', value: 'queue', label: 'Back' });
  const later = demoButton(ctx, { key: 'later', action: 'later', label: 'Jump 30 days ahead' });
  let title = '<h1 tabindex="-1">Review</h1>';
  let status = '';
  let buttons = back;

  if (state.phase === 'deciding') {
    if (state.queueStopped) status = 'Queue stopped. Restart it to confirm.';
    else if (none) status = 'Approve at least one step first.';
    buttons += button(ctx, { key: 'confirm', action: 'confirm', label: 'Confirm', kind: 'primary wide', disabled: none || state.queueStopped });
  } else if (stopped) {
    title = `<div class="done stopped">${disc('cross', 'grey')}<div><h1 tabindex="-1">Messages stopped</h1><p>Nothing was sent. Your choices are saved.</p></div></div>`;
    buttons += later;
  } else {
    title = `<div class="done">${disc('check', 'solid')}<div><h1 tabindex="-1">Done</h1>
      <p>${messages ? `Messages leave in ${LIMITS.stopMinutes} minutes.` : 'No messages to send.'}</p></div>
      ${messages ? button(ctx, { key: 'stop-messages', action: 'stop-messages', label: 'Stop messages' }) : ''}</div>`;
    buttons += later;
  }

  return `<div class="page-head">${title}</div>
    <ul class="card review-list">
      ${line('send', stopped ? 'grey' : '', b.messages, stopped ? `${messages === 1 ? 'message' : 'messages'} stopped` : `${messages === 1 ? 'message' : 'messages'} will be sent`)}
      ${line('clock', '', b.waits, 'will wait')}
      ${line('mute', '', b.leftAlone, 'will be left alone')}
      ${line('cross', 'grey', b.rejected, 'rejected')}
      ${line('undecided', 'grey', b.undecided, 'not decided', 'Nothing happens to them')}
    </ul>
    ${bar(status, buttons)}`;
}

// ---------------------------------------------------------------- 5. results

function resultLine(ctx, row) {
  const result = resultFor(ctx.state, row);
  const item = (text, extra = '') => `<li>${avatar(row)}<div><p><b>${esc(row.name)}</b> ${esc(text)}</p>${extra}</div></li>`;
  const plain = {
    undecided: 'You did not decide.',
    rejected: 'You rejected this.',
    message_stopped: 'You stopped the message.',
    step_changed: 'You chose a different step.',
    details_changed: 'You changed the message or date.',
  }[result.kind];
  if (plain) return item(plain);

  // One stored outcome starts with a condition that has been met by now.
  const text = result.outcome.text.replace(/^If you approve the message: t/, 'T');
  const second = row.followUp;
  const laterLink = row.step === 'wait_until' || (second?.step === 'send_link' && second.mayGetLink);
  return item(text, `${second ? `${quote(second.reply, second.english)}
      <p class="second">${icon('spark')}AI, second look: ${JUDGEMENT_WORDS[second.answer.judgement].toLowerCase()}, ${second.answer.confidence} confidence. ${stepWords(second.step, second.stepDate)}.</p>` : ''}
    ${laterLink ? '<p class="demo-note"><b>Demo</b>Assumes you approved the link</p>' : ''}`);
}

function resultGroup(ctx, row) {
  const { kind, outcome } = resultFor(ctx.state, row);
  if (kind === 'stored') return outcome.paid_within_30_days ? 'paid' : 'unpaid';
  return kind.endsWith('changed') ? 'unknown' : 'nothing';
}

function results(ctx) {
  const { state, rows, merchant } = ctx;
  const errors = aiErrors(state, rows);
  const others = rows.filter((row) => !errors.includes(row));
  const sum = illustration(merchant);
  const groups = [
    ['paid', 'Paid', 'blue', ''],
    ['unpaid', 'Did not pay', 'grey', ''],
    ['nothing', 'Nothing sent', 'grey', ''],
    ['unknown', 'No result', 'grey', '<p class="demo-note"><b>Demo</b>No stored result for your own changes</p>'],
  ].map(([id, title, dot, note]) => {
    const members = others.filter((row) => resultGroup(ctx, row) === id);
    return members.length ? `<section class="group"><h2><i class="dot ${dot}"></i>${title}<span>${members.length}</span></h2>${note}
      <ul>${members.map((row) => resultLine(ctx, row)).join('')}</ul></section>` : '';
  }).join('');
  const column = (n, label, kind) => `<div class="${kind}"><b>${n}</b><i style="height:${n * 3}px"></i><span>${label}</span></div>`;

  return `<div class="page-head"><div><h1 tabindex="-1">Results</h1><p>30 days after the plans stopped</p></div></div>
    <div class="results-grid"><div>
      ${errors.map((row) => `<section class="miss">${disc('warning', 'red')}<div><h2>We got ${esc(row.name)} wrong</h2>
        <p>We said "has left". Paid without a message on ${shortDate(row.outcome.paid_on)}.</p></div></section>`).join('')}
      <div class="result-groups">${groups}</div>
    </div>
    <section class="illustration"><h2>Illustration, not a result</h2>
      <div class="columns" aria-hidden="true">${column(sum.payAgainToday, 'Today', '')}${column(sum.payAgainWithQueue, 'With next steps', 'with')}</div>
      <p>If ${sum.payAgainWithQueue} of ${sum.per} pay again instead of ${sum.payAgainToday}:</p>
      <p class="gain">+${rupees(sum.monthly)}<span>a month, from ${sum.extra} more customers</span></p>
    </section></div>
    ${bar('', button(ctx, { key: 'see-learning', action: 'go', value: 'learning', label: `See what it learned${icon('next')}`, kind: 'primary' }))}`;
}

// ---------------------------------------------------------------- 6. learning

function noteCard(ctx, note) {
  const status = noteStatus(ctx.state, note);
  const use = button(ctx, { key: `use-${note.id}`, action: 'use-note', id: note.id, label: 'Use note', kind: status === 'asked' ? 'primary' : '' });
  const actions = {
    asked: use + button(ctx, { key: `no-${note.id}`, action: 'no-note', id: note.id, label: 'No thanks' }),
    used: `<p class="saved"><span class="mark approved">${icon('check')}</span>Saved. The AI will read it next month.</p>${button(ctx, { key: `remove-${note.id}`, action: 'remove-note', id: note.id, label: 'Remove', kind: 'quiet' })}`,
    declined: `<p class="saved">Nothing will change.</p>${use}`,
  }[status];
  return `<section class="note ${status}"><p class="card-label">${icon('bulb')}Suggested note for next month</p>
    <p class="note-text">${esc(note.text)}</p><p class="help">${esc(note.because)}</p><div class="note-actions">${actions}</div></section>`;
}

function learning(ctx) {
  const { state, rows } = ctx;
  const mine = changedOrRejected(state, rows);
  const errors = aiErrors(state, rows);
  const notes = suggestedNotes(state, rows);
  const card = (number, label, body) => `<section class="card fact-card"><p class="big">${number}</p><div><h2>${label}</h2>${body}</div></section>`;
  return `<div class="page-head"><div><h1 tabindex="-1">Learning</h1><p>The AI changes only when you say so</p></div></div>
    <div class="learning">
      ${notes.length ? notes.map((note) => noteCard(ctx, note)).join('') : `<p class="empty">${icon('bulb')}No new notes this month</p>`}
      <div class="facts">
        ${card(errors.length, errors.length === 1 ? 'AI mistake' : 'AI mistakes', `<p>${errors.length ? errors.map((row) => esc(row.name)).join(', ') : 'None found'}</p>`)}
        ${card(mine.length, `${mine.length === 1 ? 'suggestion' : 'suggestions'} you changed or rejected`, mine.length ? `<ul>${mine.map((row) => `<li><b>${esc(row.name)}</b> ${esc(choiceOf(state, row).reason)}</li>`).join('')}</ul>` : '<p>None</p>')}
      </div>
    </div>
    ${bar('', demoButton(ctx, { key: 'again', action: 'reset', label: 'Start again' }))}`;
}
