import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createChoreApi } from '../src/choreApi.js';
import { assigneeFor, freezerItems, isFreezerDay, loadFreezerChore } from '../src/choreModel.js';
import { addDays } from '../src/readers/shared.js';

const plan = JSON.parse(fs.readFileSync(new URL('../../contracts/examples/plan.json', import.meta.url)));
const row = (ingredient_id, quantity) => ({ ingredient_id, display: ingredient_id, quantity, unit: 'g' });
const slot = (meal, recipe_name, ...ingredients) => ({ date: '2026-10-20', meal, recipe_name, ingredients });

test('freezerItems adds up lunch and dinner and skips what is not frozen', () => {
  const items = freezerItems({ slots: [slot('lunch', 'A', row('chicken', 260), row('rice', 70)), slot('dinner', 'B', row('chicken', 100), row('fish_tuna_canned', 80))] }, '2026-10-20');
  assert.deepEqual(items.map(({ display, quantity, recipes }) => ({ display, quantity, recipes })), [{ display: 'chicken', quantity: 360, recipes: ['A', 'B'] }]);
  assert.deepEqual(freezerItems(null, '2026-10-20'), []);
});

test('turns alternate over the five freezer days, and the weekend uses up no turn', () => {
  const freezerDays = Array.from({ length: 28 }, (_, i) => addDays('2026-10-18', i)).filter(isFreezerDay);
  assert.equal(freezerDays.length, 20);
  freezerDays.slice(1).forEach((date, i) => assert.notEqual(assigneeFor(date).id, assigneeFor(freezerDays[i]).id, date));
  assert.deepEqual(['2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'].map(isFreezerDay), [true, false, false, true]);
  assert.equal(assigneeFor('2026-10-23').id, assigneeFor('2026-10-25').id); // Friday shows who is next
  assert.equal(assigneeFor('2026-10-24').id, assigneeFor('2026-10-25').id);
});

test('the shared done state is read, set and cleared, and a missing login is recognisable', async t => {
  const calls = [];
  let reply = { status: 200, body: { chore: 'freezer', date: '2026-10-20', done: true, done_by: 'someone', done_at: '2026-10-20T18:00:00-05:00' } };
  t.mock.method(globalThis, 'fetch', async (url, { method }) => { calls.push([method, url]); return new Response(JSON.stringify(reply.body), { status: reply.status }); });
  const api = createChoreApi('/api/v1/');
  assert.deepEqual(await api.get('2026-10-20'), { done: true, doneBy: 'someone' });
  await api.setDone('2026-10-20', true);
  await api.setDone('2026-10-20', false);
  const url = '/api/v1/chores/freezer/2026-10-20';
  assert.deepEqual(calls, [['GET', url], ['PUT', url], ['DELETE', url]]);
  await assert.rejects(api.get('2026-10-21'), { code: 'source_invalid' }); // an answer for another day
  reply = { status: 401, body: { error: { code: 'unauthenticated', message: 'Log in to continue.', details: [] } } };
  await assert.rejects(api.setDone('2026-10-20', true), { status: 401, code: 'unauthenticated' });
});

test('on Sunday the chore reads next week, on Friday there is nothing for Saturday', async () => {
  const ranges = [];
  const reader = { async listPlans(range) { ranges.push(range); return { items: [plan] }; }, async getPlan() { return plan; } };
  const sunday = await loadFreezerChore(reader, '2026-10-18');
  assert.deepEqual(ranges, [{ from: '2026-10-19', to: '2026-10-25' }]);
  assert.deepEqual([sunday.forDate, sunday.items[0].display, sunday.items[0].quantity], ['2026-10-19', 'Pollo', 360]);
  assert.deepEqual((await loadFreezerChore(reader, '2026-10-23')).items, []);
  assert.equal((await loadFreezerChore(reader, '2026-10-25')).hasPlan, false);
});
