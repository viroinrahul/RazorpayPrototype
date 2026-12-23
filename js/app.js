// Starts the demo, listens for clicks and draws the current screen.

import { MESSAGE_STEPS, DATED_STEPS, templateFor } from './rules.js';
import {
  approve, checkChange, confirm, createState, currentStep, decideAgain, loadRows,
  reject, saveChange, stopMessages, toggle, undo,
} from './state.js';
import { nextInGuide } from './guide.js';
import { canVisit, editHelp, render } from './views.js';
import { approvedWords } from './text.js';

const app = document.getElementById('app');
const announcer = document.getElementById('announcer');

let data;
let rows;
let state;
let form = null; // the open edit, until it is saved or cancelled
let queueScroll = 0;

const rowById = (id) => rows.find((row) => row.id === id);

function context() {
  return {
    state,
    rows,
    form,
    row: rowById(state.customerId),
    next: nextInGuide(state, rows),
    merchant: data.merchant,
    dates: data.dates,
    rejectReasons: data.demo.reject_reasons,
  };
}

// ---------------------------------------------------------------- drawing

/** Redraws the same screen and keeps the keyboard focus where it was. */
function redraw(focusKey = document.activeElement?.dataset?.key) {
  app.innerHTML = render(context());
  const target = focusKey && app.querySelector(`[data-key="${focusKey}"]:not(:disabled)`);
  if (target) target.focus({ preventScroll: true });
}

/** Draws a new screen, moves focus to its heading and scrolls to the right place. */
function show(view, { customerId = null, addToHistory = true } = {}) {
  if (state.view === 'queue') queueScroll = window.scrollY;
  Object.assign(state, { view, customerId, rejecting: false });
  if (addToHistory) history.pushState({ view, customerId }, '');
  app.innerHTML = render(context());
  app.querySelector('main').classList.add('enter'); // plays once, not on every redraw
  if (view !== 'home') app.querySelector('h1')?.focus({ preventScroll: true });
  window.scrollTo(0, view === 'queue' ? queueScroll : 0);
  if (view === 'queue') scrollToNext();
}

function scrollToNext() {
  const target = app.querySelector('.row .is-next');
  if (!target) return;
  const box = target.getBoundingClientRect();
  if (box.top < 90 || box.bottom > window.innerHeight - 100) target.scrollIntoView({ block: 'center' });
}

function say(text) {
  state.status = text;
  announcer.textContent = text;
}

// ---------------------------------------------------------------- moving between screens

function go(view) {
  if (!canVisit(state, view)) return;
  if (view === 'queue' && state.phase === 'stopped') {
    decideAgain(state);
    say('Messages stopped. Your choices are still here.');
  }
  show(view);
}

function reset() {
  state = createState(rows);
  form = null;
  queueScroll = 0;
  announcer.textContent = '';
  show('home', { addToHistory: false });
  history.replaceState({ view: 'home', customerId: null }, '');
}

function openEdit(row) {
  const { step, stepDate, draft } = currentStep(state, row);
  form = { step, stepDate, draft, reason: null, tried: false };
  show('edit', { customerId: row.id });
}

/** A new step gets its stored message if there is one, or else the fixed template. */
function changeStep(row, step) {
  const saved = currentStep(state, row);
  const stored = [saved, row].find((option) => option.step === step);
  form.step = step;
  form.stepDate = DATED_STEPS.includes(step) ? stored?.stepDate ?? null : null;
  form.draft = MESSAGE_STEPS.includes(step) ? stored?.draft ?? templateFor(step) : null;
}

// ---------------------------------------------------------------- actions

const actions = {
  go: ({ value }) => go(value),
  open: ({ id }) => {
    state.opened.add(id);
    show('customer', { customerId: id });
  },
  about: () => document.getElementById('about').showModal(),
  'skip-guide': () => {
    state.guideOn = false;
    redraw();
    app.querySelector('h1')?.focus({ preventScroll: true });
  },
  'stop-queue': () => {
    state.queueStopped = true;
    stopMessages(state); // messages that have not left yet are stopped too
    announcer.textContent = 'Queue stopped. Nothing will be suggested or sent.';
    redraw('restart');
  },
  'restart-queue': () => {
    state.queueStopped = false;
    decideAgain(state);
    say('Queue restarted.');
    redraw('stop');
  },
  approve: () => {
    const row = rowById(state.customerId);
    approve(state, row);
    say(`${row.name}: ${approvedWords(row.step)}`);
    show('queue');
  },
  reject: () => {
    state.rejecting = true;
    redraw('reason-0');
  },
  'reject-cancel': () => {
    state.rejecting = false;
    redraw('reject');
  },
  'reject-reason': ({ value }) => {
    const row = rowById(state.customerId);
    reject(state, row, value);
    state.rejecting = false;
    say(`${row.name}: Rejected. Nothing will be sent.`);
    redraw('back');
  },
  undo: () => {
    const row = rowById(state.customerId);
    undo(state, row);
    say(`${row.name}: Not decided.`);
    redraw('approve');
  },
  edit: () => openEdit(rowById(state.customerId)),
  'edit-cancel': () => {
    form = null;
    show('customer', { customerId: state.customerId });
  },
  save: () => {
    const row = rowById(state.customerId);
    form.tried = true;
    if (checkChange(state, row, form).length) {
      updateEditHelp();
      document.getElementById('edit-problems').scrollIntoView({ block: 'center' });
      return;
    }
    const { step, stepDate, draft, reason } = form;
    saveChange(state, row, { step, stepDate, draft, reason });
    form = null;
    say(`${row.name}: Changed and approved.`);
    show('queue');
  },
  confirm: () => {
    confirm(state, rows);
    state.status = '';
    redraw('later');
    announcer.textContent = app.querySelector('h1').textContent;
    window.scrollTo(0, 0);
  },
  'stop-messages': () => {
    stopMessages(state);
    redraw('later');
    announcer.textContent = 'Messages stopped. Nothing was sent.';
  },
  later: () => {
    state.phase = 'after';
    show('results');
  },
  'use-note': ({ id }) => {
    state.notes.set(id, 'used');
    redraw(`remove-${id}`);
    announcer.textContent = 'Note saved.';
  },
  'remove-note': ({ id }) => {
    state.notes.delete(id);
    redraw(`use-${id}`);
    announcer.textContent = 'Note removed.';
  },
  'no-note': ({ id }) => {
    state.notes.set(id, 'declined');
    redraw(`use-${id}`);
    announcer.textContent = 'Note not used.';
  },
  reset,
};

app.addEventListener('click', (event) => {
  const target = event.target.closest('button[data-action]');
  if (target) {
    if (!target.disabled) actions[target.dataset.action]?.(target.dataset);
    return;
  }
  // The whole row opens the customer. The button inside it serves the keyboard.
  const row = event.target.closest('[data-open]');
  if (row && !event.target.closest('.cell-tick')) actions.open({ id: row.dataset.open });
});

app.addEventListener('change', (event) => {
  const { target } = event;
  if (target.dataset.action === 'tick') {
    const row = rowById(target.dataset.id);
    toggle(state, row);
    say(`${row.name}: ${target.checked ? 'Selected.' : 'Not selected.'}`);
    redraw();
  } else if (target.name === 'step') {
    changeStep(rowById(state.customerId), target.value);
    redraw('edit-step');
  } else if (target.name === 'reason') {
    form.reason = target.value;
    updateEditHelp();
  }
});

app.addEventListener('input', ({ target }) => {
  if (target.name === 'draft') form.draft = target.value;
  else if (target.name === 'stepDate') form.stepDate = target.value || null;
  else return;
  updateEditHelp();
});

app.addEventListener('submit', (event) => event.preventDefault());

function updateEditHelp() {
  const help = editHelp(context());
  document.getElementById('edit-preview').innerHTML = help.preview;
  document.getElementById('edit-problems').innerHTML = help.problems;
}

/** The browser's Back button moves between screens but never undoes a choice. */
window.addEventListener('popstate', ({ state: entry }) => {
  if (!state) return;
  let { view, customerId } = entry ?? { view: 'home', customerId: null };
  if (view === 'edit') view = 'customer';
  if (!canVisit(state, view)) view = 'queue';
  if (view === 'queue' && state.phase === 'stopped') decideAgain(state);
  form = null;
  show(view, { customerId, addToHistory: false });
});

// ---------------------------------------------------------------- start

try {
  const response = await fetch('data/sample_customers.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  data = await response.json();
  rows = loadRows(data);
  document.getElementById('about-text').textContent = data.demo.banner;
  state = createState(rows);
  reset();
} catch (error) {
  console.error(error);
  app.innerHTML = '<p class="load-note">The sample data did not load. If you opened this file from a folder, start a small web server first (see the README). Otherwise, reload the page.</p>';
}
