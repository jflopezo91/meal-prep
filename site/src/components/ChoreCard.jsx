import { useEffect, useRef, useState } from 'react';
import { Check, Snowflake } from 'lucide-react';
import { createReader } from '../readers/index.js';
import { formatDay } from '../dates.js';
import { assigneeFor, loadFreezerChore } from '../choreModel.js';
import { cn } from '../lib/utils';
import { Celebration } from './Celebration.jsx';

function Character({ character, scenery, done }) {
  const container = useRef(null);
  const scene = useRef(null);
  const wasDone = useRef(done);
  useEffect(() => {
    let live = true;
    // The 3D code is large, so it loads on its own after the page. Without WebGL the card works without it.
    import('./characterScene.js').then(({ mountCharacter }) => { if (live) scene.current = mountCharacter(container.current, character, scenery); }).catch(() => {});
    return () => { live = false; scene.current?.stop(); scene.current = null; };
  }, [character, scenery]);
  useEffect(() => {
    if (done && !wasDone.current) scene.current?.cheer();
    wasDone.current = done;
  }, [done]);
  return <div ref={container} aria-hidden="true" className="relative overflow-hidden h-56 sm:h-64 w-full" />;
}

const doneKey = date => `chore:freezer:${date}`;
function readDone(date) { try { return window.localStorage.getItem(doneKey(date)) === '1'; } catch { return false; } }

// Remount per day (key={today}). UI stage: "done" is kept on this device only.
export function ChoreCard({ today }) {
  const [chore, setChore] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(() => readDone(today));
  const [bursts, setBursts] = useState(0);

  useEffect(() => {
    let live = true;
    loadFreezerChore(createReader(), today)
      .then(next => { if (live) { setChore(next); setError(null); } })
      .catch(err => { if (live) setError(err?.message || 'Unknown error.'); });
    return () => { live = false; };
  }, [today, attempt]);

  const toggle = () => {
    const next = !done;
    setDone(next);
    if (next) setBursts(count => count + 1);
    try { if (next) window.localStorage.setItem(doneKey(today), '1'); else window.localStorage.removeItem(doneKey(today)); } catch { /* browser storage may be disabled */ }
  };

  if (error) return <div role="alert" className="text-sm text-slate-600 dark:text-slate-300">Could not load today's chore: {error} <button className="ml-2 min-h-11 underline" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>;
  // Whose turn it is depends only on the date, so the 3D scene starts loading while the chore does.
  const person = assigneeFor(today);
  const { items = [], forDate, hasPlan } = chore ?? {};
  return (
    <section aria-label="Today's chore" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden grid sm:grid-cols-[15rem_1fr]">
      <div className="relative bg-gradient-to-b from-sky-100 to-indigo-100 dark:from-sky-950 dark:to-indigo-950">
        <Character character={person.character} scenery={person.scenery} done={done} />
        {done && bursts > 0 && <Celebration key={bursts} />}
      </div>
      {!chore ? <p className="p-5 text-sm text-slate-500">Loading today's chore…</p> : <div className="p-5 flex flex-col gap-4">
        <div>
          <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-300">{items.length > 0 ? `${person.name}'s turn` : 'No chore today'}</p>
          <h2 className="mt-1 text-lg font-bold flex items-center gap-2"><Snowflake size={18} className="shrink-0 text-sky-500" />{items.length > 0 ? 'Take out of the freezer' : 'Nothing to take out'}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{items.length > 0 || hasPlan ? `For ${formatDay(forDate)}` : `No plan yet for ${formatDay(forDate)}`}</p>
        </div>
        {items.length > 0 && <>
          <ul className={cn('space-y-2 text-sm', done && 'opacity-50 line-through')}>
            {items.map(item => (
              <li key={item.key} className="flex items-baseline justify-between gap-3">
                <span><span className="font-medium">{item.display}</span> <span className="text-slate-500 dark:text-slate-400">· {item.recipes.join(', ')}</span></span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{item.quantity} {item.unit}</span>
              </li>
            ))}
          </ul>
          <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300 empty:hidden">{done ? `Nice work, ${person.name}! Tomorrow is sorted.` : ''}</p>
          <button onClick={toggle} aria-pressed={done}
            className={cn('mt-auto self-start min-h-11 px-4 inline-flex items-center gap-2 rounded-lg text-sm font-medium', done ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100' : 'bg-indigo-600 text-white')}>
            <Check size={18} />{done ? 'Done' : 'Mark as done'}
          </button>
        </>}
      </div>}
    </section>
  );
}
