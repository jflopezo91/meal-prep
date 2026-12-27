import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assigneeFor, freezerItems, loadFreezerChore } from '../src/choreModel.js';

const plan = JSON.parse(fs.readFileSync(new URL('../../contracts/examples/plan.json', import.meta.url)));
const row = (ingredient_id, quantity) => ({ ingredient_id, display: ingredient_id, quantity, unit: 'g' });
const slot = (meal, recipe_name, ...ingredients) => ({ date: '2026-10-20', meal, recipe_name, ingredients });

test('freezerItems adds up lunch and dinner and skips what is not frozen', () => {
  const items = freezerItems({ slots: [slot('lunch', 'A', row('chicken', 260), row('rice', 70)), slot('dinner', 'B', row('chicken', 100), row('fish_tuna_canned', 80))] }, '2026-10-20');
  assert.deepEqual(items.map(({ display, quantity, recipes }) => ({ display, quantity, recipes })), [{ display: 'chicken', quantity: 360, recipes: ['A', 'B'] }]);
  assert.deepEqual(freezerItems(null, '2026-10-20'), []);
});

test('turns alternate by day', () => {
  assert.notEqual(assigneeFor('2026-10-19').id, assigneeFor('2026-10-20').id);
  assert.equal(assigneeFor('2026-10-19').id, assigneeFor('2026-10-21').id);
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
