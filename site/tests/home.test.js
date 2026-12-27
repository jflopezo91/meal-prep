import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadToday, mealsOn, weekendDay } from '../src/dayModel.js';
import { HOME, MEAL_PREP, ROUTE_HASH, routeFromHash } from '../src/routes.js';

const plan = JSON.parse(fs.readFileSync(new URL('../../contracts/examples/plan.json', import.meta.url)));
const readerWith = items => ({
  ranges: [],
  async listPlans(range) { this.ranges.push(range); return { items }; },
  async getPlan(id) { assert.equal(id, plan.plan_id); return plan; },
});

test('routes: Meal Prep has its own address and anything else is Home', () => {
  assert.equal(routeFromHash(ROUTE_HASH[MEAL_PREP]), MEAL_PREP);
  for (const hash of ['', '#', ROUTE_HASH[HOME], '#/unknown']) assert.equal(routeFromHash(hash), HOME);
});

test('mealsOn returns lunch then dinner of that date, ready for a card', () => {
  const meals = mealsOn({ ...plan, slots: [...plan.slots].reverse() }, '2026-10-19');
  assert.deepEqual(meals.map(slot => [slot.date, slot.meal]), [['2026-10-19', 'lunch'], ['2026-10-19', 'dinner']]);
  assert.equal(meals[0].recipeName, 'Pollo toscano');
  assert.equal(meals[0].carbQty, 70);
  assert.equal(meals[1].carb, 'none');
});

test('weekendDay names only Saturday and Sunday', () => {
  assert.deepEqual(['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26'].map(weekendDay), [null, 'sat', 'sun', null]);
});

test('loadToday asks for the current week and uses the date in the plan timezone', async () => {
  const reader = readerWith([plan]);
  const result = await loadToday(reader, zone => (zone === plan.timezone ? '2026-10-20' : '2026-10-21'));
  assert.deepEqual(reader.ranges, [{ from: '2026-10-19', to: '2026-10-25' }]);
  assert.equal(result.date, '2026-10-20');
  assert.equal(result.hasPlan, true);
  assert.ok(result.meals.length > 0 && result.meals.every(slot => slot.date === '2026-10-20'));
});

test('loadToday reports a week without a plan', async () => {
  assert.deepEqual(await loadToday(readerWith([]), () => '2026-10-20'), { date: '2026-10-20', hasPlan: false, meals: [] });
});
