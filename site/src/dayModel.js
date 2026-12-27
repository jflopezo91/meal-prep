import { addDays } from './readers/shared.js';
import { mondayOf, todayIn } from './dates.js';

export const MEALS = ['lunch', 'dinner'];
export const WEEKEND_COPY = {
  sat: {
    badge: 'Saturday',
    title: 'Eat outside',
    description: 'No cooking planned. Leave room for a lunch out, a casual dinner, or whatever sounds good that day.'
  },
  sun: {
    badge: 'Sunday',
    title: 'Kitchen off',
    description: 'Recovery day. Keep it flexible with leftovers, takeout, or a spontaneous plan before the next prep cycle.'
  }
};

// The weekend day key ('sat' or 'sun') of a YYYY-MM-DD date, or null on a weekday.
export function weekendDay(date) {
  return { 0: 'sun', 6: 'sat' }[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? null;
}

// A plan slot as the meal card and recipe dialog expect it.
export function toCardSlot(dto) {
  return { ...dto, recipeName: dto.recipe_name, proteinQty: dto.protein_quantity.value, proteinUnit: dto.protein_quantity.unit, carb: dto.carb ?? 'none', carbQty: dto.carb_quantity?.value, carbUnit: dto.carb_quantity?.unit, ingredients: dto.ingredients.map(i => ({ ...i, qty: i.quantity })) };
}

export function mealsOn(plan, date) {
  return MEALS.map(meal => plan.slots.find(slot => slot.date === date && slot.meal === meal)).filter(Boolean).map(toCardSlot);
}

// Today's date and meals. hasPlan is false when the week has no plan.
export async function loadToday(reader, today = todayIn) {
  const localDate = today();
  const from = mondayOf(localDate);
  const { items } = await reader.listPlans({ from, to: addDays(from, 6) });
  const summary = items.find(item => item.week_start === from);
  if (!summary) return { date: localDate, hasPlan: false, meals: [] };
  const plan = await reader.getPlan(summary.plan_id);
  const date = today(plan.timezone);
  return { date, hasPlan: true, meals: mealsOn(plan, date) };
}
