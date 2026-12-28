import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { MealCard } from './MealCard';
import { RecipeModal } from './RecipeModal';
import { WeekendCard } from './WeekendCard';
import { createReader } from '../readers/index.js';
import { formatDay, todayIn } from '../dates.js';
import { loadToday, weekendDay } from '../dayModel.js';
import { MEAL_PREP, ROUTE_HASH } from '../routes.js';

// Chores are private to the household: the public (static) build contains none of this code.
const ChoreCard = import.meta.env.VITE_READER_MODE === 'static' ? null : lazy(() => import('./ChoreCard.jsx').then(module => ({ default: module.ChoreCard })));
const loadCharacterCode = import.meta.env.VITE_READER_MODE === 'static' ? null : () => import('./characterScene.js');

function TodayMeals({ day, error, onRetry, onSelect }) {
  const panel = 'rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-slate-600 dark:text-slate-300';
  if (!day) {
    return error
      ? <div role="alert" className={panel}>Could not load today's meals: {error} <button className="ml-2 min-h-11 underline" onClick={onRetry}>Retry</button></div>
      : <div className={panel}>Loading today's meals…</div>;
  }
  if (day.meals.length > 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {day.meals.map(slot => <MealCard key={slot.assignment_id} slot={slot} onClick={() => onSelect(slot)} />)}
      </div>
    );
  }
  const weekend = weekendDay(day.date);
  if (weekend) return <div className="flex"><WeekendCard day={weekend} /></div>;
  return (
    <div className={panel}>
      {day.hasPlan ? 'No meals planned for today.' : 'No plan for this week yet.'} <a className="ml-2 underline" href={ROUTE_HASH[MEAL_PREP]}>Open Meal Prep</a>
    </div>
  );
}

export function HomeView({ theme, onToggleTheme }) {
  const [day, setDay] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    try {
      const next = await loadToday(createReader());
      if (current === generation.current) { setDay(next); setError(null); }
    } catch (err) {
      // Never leave an earlier day's meals on screen as if they were today's.
      if (current === generation.current) { setDay(previous => (previous?.date === todayIn() ? previous : null)); setError(err?.message || 'Unknown error.'); }
    }
  }, []);

  // The 3D code is the largest download of the page: fetch it alongside today's meals.
  useEffect(() => { loadCharacterCode?.().catch(() => {}); }, []);

  // Reload when the page comes back into view: a phone or tablet may have kept it open since yesterday.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    void Promise.resolve().then(load);
    document.addEventListener('visibilitychange', onVisible);
    return () => { generation.current += 1; document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Today</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{formatDay(day?.date ?? todayIn())}</p>
        </div>
        <button onClick={onToggleTheme} aria-label="Toggle theme"
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
      <TodayMeals day={day} error={error} onRetry={() => { setError(null); void load(); }} onSelect={setSelected} />
      {day && ChoreCard && <Suspense fallback={null}><ChoreCard key={day.date} today={day.date} /></Suspense>}
      {selected && <RecipeModal slot={selected} onClose={() => setSelected(null)} />}
    </main>
  );
}
