// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AI_INPUT_FIELDS, applyRules, buildAiInput, checkAiAnswer, checkMessage, entersQueue,
  fillMessage, fixedRule, mayMessage,
} from '../js/rules.js';
import {
  aiErrors, approve, buckets, canTick, checkChange, choiceOf, confirm, createState, decideAgain,
  illustration, loadRows, readyCount, reject, resultFor, saveChange, stopMessages, suggestedNotes, toggle, undo,
} from '../js/state.js';

const data = JSON.parse(readFileSync(new URL('../data/sample_customers.json', import.meta.url)));
const byName = (rows, name) => rows.find((row) => row.name === name);
const original = (name) => structuredClone(data.customers.find((c) => c.first_name === name));
const count = (state, rows) => Object.values(buckets(state, rows)).map((list) => list.length);
const setup = () => { const rows = loadRows(data); return { rows, state: createState(rows) }; };

test('the rules give the same results as the sample file', () => {
  for (const [i, row] of loadRows(data).entries()) {
    const saved = data.customers[i];
    assert.deepEqual(row.problems, [], row.name);
    assert.equal(row.risk.fromRules, saved.annoyance_risk.level_from_rules, row.name);
    assert.equal(row.risk.fromTone, saved.annoyance_risk.level_from_ai_tone, row.name);
    assert.equal(row.risk.level, saved.annoyance_risk.final_level, row.name);
    assert.equal(row.risk.reason, saved.annoyance_risk.reason_on_screen, row.name);
    assert.equal(row.preSelected, saved.pre_selected, row.name);
    assert.deepEqual(row.fixed, saved.reason_code_table, row.name);
    if (row.followUp) {
      assert.deepEqual(row.followUp.problems, [], row.name);
      assert.equal(row.followUp.risk.reason, saved.follow_up.annoyance_risk.reason_on_screen);
      assert.equal(row.followUp.risk.level, saved.follow_up.annoyance_risk.final_level);
    }
  }
});

test('only halted plans enter', () => {
  assert.equal(entersQueue('halted'), true);
  for (const status of ['cancelled', 'paused', 'active']) assert.equal(entersQueue(status), false);
});

test('the AI input holds no name or contact details', () => {
  const record = { ...original('Asha').input, first_name: 'Asha', upi_id: 'someone@bank' };
  record.support_messages = [{ date: '2026-11-08', language: 'en', text: 'Call me on +00 00000 00000 or pay someone@bank' }];
  const input = buildAiInput(record);
  assert.deepEqual(Object.keys(input), AI_INPUT_FIELDS);
  assert.equal(input.support_messages[0].text, 'Call me on [hidden] or pay [hidden]');
});

test('an opted-out customer is left alone without the AI', () => {
  const { input, ai_output: answer } = original('Asha');
  const row = applyRules({ input: { ...input, opted_out: true }, answer });
  assert.equal(row.step, 'leave_alone');
  assert.equal(row.answer, null);
  assert.equal(row.risk.level, 'High');
  assert.equal(row.preSelected, false);
});

test('broken or disallowed AI answers are never shown or selected', () => {
  const { input, ai_output: good } = original('Asha');
  const bad = [
    null, 'text', {}, { ...good, judgement: 'maybe' }, { ...good, reasons: [] },
    { ...good, judgement: 'has_left' }, { ...good, judgement: 'not_sure', confidence: 'low' },
    { ...good, step: 'wait_until', message: null, step_date: '2026-12-09' },
    { ...good, step: 'leave_alone' },
    { ...good, message: { language: 'en', text: 'Pay ₹299 here: {payment_link}' } },
  ];
  for (const answer of bad) {
    const row = applyRules({ input, answer });
    assert.equal(row.readable, false, JSON.stringify(answer));
    assert.equal(row.step, null);
    assert.equal(row.preSelected, false);
  }
  const lastDay = { ...good, step: 'wait_until', message: null, step_date: '2026-12-08' };
  assert.deepEqual(checkAiAnswer(lastDay, input), []);
});

test('messages with amounts, links or wrong placeholders are blocked', () => {
  for (const text of ['Pay Rs 299 {payment_link}', 'Get 20% off {payment_link}', 'https://x.y {payment_link}',
    'Go to evil.com {payment_link}', 'Hi {phone} {payment_link}', 'Hi {first_name', 'Pay now', '', 'x'.repeat(300)]) {
    assert.ok(checkMessage(text, 'send_link').length, text);
  }
  assert.ok(checkMessage('Still want it? {payment_link}', 'ask_question').length);
  assert.equal(fillMessage('Hi {first_name}', { first_name: 'Asha' }), 'Hi Asha\nReply STOP to opt out.');
});

test('one message per failed payment, plus one link after a reply', () => {
  assert.equal(mayMessage({ messagesStarted: 0 }), true);
  assert.equal(mayMessage({ messagesStarted: 1 }), false);
  assert.equal(mayMessage({ messagesStarted: 1, isLinkAfterReply: true }), true);
  assert.equal(mayMessage({ messagesStarted: 1, isLinkAfterReply: true, extraLinkSent: true }), false);
});

test('fixed rule', () => {
  const at = (failure_reason) => fixedRule({ failure_reason, today: '2026-12-15' });
  assert.deepEqual(at('insufficient_funds'), { step: 'wait_until', date: '2027-01-01' });
  assert.equal(at('mandate_paused').step, 'ask_question');
  assert.equal(at('anything_else').step, 'send_link');
});

test('guided path gives 4 messages, 1 wait, 2 left alone, 1 rejected, 4 undecided', () => {
  const { rows, state } = setup();
  assert.equal(readyCount(state, rows), 6);
  approve(state, byName(rows, 'Asha'));
  assert.equal(readyCount(state, rows), 6);
  approve(state, byName(rows, 'Dev'));
  assert.equal(readyCount(state, rows), 7);
  reject(state, byName(rows, 'Jaya'), 'I will speak to them myself');
  assert.equal(readyCount(state, rows), 7);
  assert.deepEqual(count(state, rows), [4, 1, 2, 1, 4]);
  confirm(state, rows);
  assert.deepEqual(aiErrors(state, rows).map((row) => row.name), ['Imran']);
});

test('the five counts always add up to 12', () => {
  const { rows, state } = setup();
  const moves = [approve, (s, r) => reject(s, r, 'x'), undo, toggle,
    (s, r) => saveChange(s, r, { step: 'leave_alone', stepDate: null, draft: null, reason: 'x' })];
  for (let i = 0; i < 500; i += 1) {
    moves[(i * 7) % 5](state, rows[(i * 5 + Math.floor(i / 12)) % 12]);
    assert.equal(count(state, rows).reduce((a, b) => a + b), 12);
  }
});

test('High risk must be opened before it can be ticked', () => {
  const { rows, state } = setup();
  const jaya = byName(rows, 'Jaya');
  assert.equal(canTick(state, jaya), false);
  toggle(state, jaya);
  assert.equal(choiceOf(state, jaya).decision, 'undecided');
  state.opened.add(jaya.id);
  toggle(state, jaya);
  assert.equal(choiceOf(state, jaya).decision, 'selected');
});

test('a stopped queue takes no decisions', () => {
  const { rows, state } = setup();
  state.queueStopped = true;
  approve(state, byName(rows, 'Dev'));
  confirm(state, rows);
  assert.equal(readyCount(state, rows), 6);
  assert.equal(state.phase, 'deciding');
});

test('stopping messages keeps approvals, and Rajan can confirm again', () => {
  const { rows, state } = setup();
  confirm(state, rows);
  stopMessages(state);
  assert.equal(readyCount(state, rows), 6);
  assert.equal(resultFor(state, byName(rows, 'Asha')).kind, 'message_stopped');
  assert.equal(resultFor(state, byName(rows, 'Bhavesh')).kind, 'stored');
  decideAgain(state);
  confirm(state, rows);
  assert.equal(state.messagesStarted.size, 4);
  assert.equal(resultFor(state, byName(rows, 'Asha')).kind, 'stored');
});

test('results after 30 days follow the choices', () => {
  const { rows, state } = setup();
  saveChange(state, byName(rows, 'Asha'), { step: 'leave_alone', stepDate: null, draft: null, reason: 'Wrong step' });
  reject(state, byName(rows, 'Imran'), 'Wrong judgement');
  confirm(state, rows);
  assert.equal(resultFor(state, byName(rows, 'Asha')).kind, 'step_changed');
  assert.equal(resultFor(state, byName(rows, 'Imran')).kind, 'rejected');
  assert.equal(resultFor(state, byName(rows, 'Charu')).kind, 'undecided');
  assert.equal(resultFor(state, byName(rows, 'Dev')).kind, 'stored');
  assert.deepEqual(aiErrors(state, rows), []);
});

test('a note is suggested after a mistake, or after three similar changes', () => {
  const { rows, state } = setup();
  confirm(state, rows);
  assert.deepEqual(suggestedNotes(state, rows).map((note) => note.id), ['mistake']);
  decideAgain(Object.assign(state, { phase: 'stopped' }));
  for (const name of ['Asha', 'Charu']) reject(state, byName(rows, name), 'Too risky to message now');
  for (const name of ['Dev', 'Esha', 'Imran']) reject(state, byName(rows, name), 'I know something else');
  assert.deepEqual(suggestedNotes(state, rows), []);
  reject(state, byName(rows, 'Jaya'), 'Too risky to message now');
  assert.deepEqual(suggestedNotes(state, rows).map((note) => note.id), ['reason-3']);
});

test('an edit needs a real change, a reason and an allowed date', () => {
  const { rows, state } = setup();
  const asha = byName(rows, 'Asha');
  const same = { step: 'send_link', stepDate: null, draft: asha.draft, reason: 'Wrong step' };
  assert.equal(checkChange(state, asha, same).length, 1);
  assert.equal(checkChange(state, asha, { ...same, step: 'leave_alone', draft: null }).length, 0);
  assert.equal(checkChange(state, asha, { ...same, step: 'wait_until', draft: null }).length, 1);
  assert.equal(checkChange(state, asha, { ...same, step: 'leave_alone', draft: null, reason: null }).length, 1);
});

test('illustration', () => {
  const { extra, monthly } = illustration(data.merchant);
  assert.deepEqual([extra, monthly], [10, 2990]);
});
