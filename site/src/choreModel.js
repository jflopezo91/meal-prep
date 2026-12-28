import { addDays } from './readers/shared.js';
import { mondayOf } from './dates.js';
import { MEALS } from './dayModel.js';

// Proteins kept in the freezer. Not here: eggs, ham and canned tuna.
const FROZEN = new Set(['chicken', 'beef', 'liver', 'pork', 'fish_salmon', 'fish_tuna_fillet', 'fish_tilapia', 'shrimp', 'sausage']);

// `character` names the stand-in and the optional model file.
export const PEOPLE = [
  { id: 'minion', name: 'Minion', character: 'copito', scenery: 'town' },
  { id: 'luffy', name: 'Luffy', character: 'pomo', scenery: 'sea' },
];

// Nobody cooks at the weekend, so the freezer days are Sunday (for Monday) to Thursday (for Friday).
const DAYS_PER_WEEK = 5;
const FIRST_SUNDAY = Date.parse('1970-01-04T00:00:00Z');
const daysSince = date => Math.round((Date.parse(`${date}T00:00:00Z`) - FIRST_SUNDAY) / 86400000);
export const isFreezerDay = date => new Date(`${date}T00:00:00Z`).getUTCDay() < DAYS_PER_WEEK;

// Turns alternate over freezer days only, so Thursday and Sunday go to different people. On Friday and Saturday this
// is whoever is next, on Sunday.
export function assigneeFor(date) {
  const days = daysSince(date), week = Math.floor(days / 7);
  const turn = week * DAYS_PER_WEEK + Math.min(days - week * 7, DAYS_PER_WEEK);
  return PEOPLE[((turn % PEOPLE.length) + PEOPLE.length) % PEOPLE.length];
}

// What to take out for the meals of `date`: one line per ingredient, amounts added across lunch and dinner.
export function freezerItems(plan, date) {
  const items = new Map();
  for (const slot of plan?.slots ?? []) {
    if (slot.date !== date || !MEALS.includes(slot.meal)) continue;
    for (const { ingredient_id: id, display, quantity, unit } of slot.ingredients) {
      if (!FROZEN.has(id)) continue;
      const key = `${id}|${unit}`;
      const item = items.get(key) ?? { key, display, quantity: 0, unit, recipes: [] };
      item.quantity += quantity;
      if (!item.recipes.includes(slot.recipe_name)) item.recipes.push(slot.recipe_name);
      items.set(key, item);
    }
  }
  return [...items.values()];
}

// Today's freezer chore. On Sunday, tomorrow belongs to next week's plan. hasPlan is false when that week has none.
export async function loadFreezerChore(reader, today) {
  const forDate = addDays(today, 1);
  if (!isFreezerDay(today)) return { date: today, forDate, person: assigneeFor(today), cooking: false, hasPlan: false, items: [] };
  const from = mondayOf(forDate);
  const { items } = await reader.listPlans({ from, to: addDays(from, 6) });
  const summary = items.find(item => item.week_start === from);
  const plan = summary ? await reader.getPlan(summary.plan_id) : null;
  return { date: today, forDate, person: assigneeFor(today), cooking: true, hasPlan: !!plan, items: freezerItems(plan, forDate) };
}
