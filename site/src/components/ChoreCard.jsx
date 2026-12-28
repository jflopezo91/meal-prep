import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Check, Snowflake } from 'lucide-react';
import { authStore } from '../auth/authStore.js';
import { isUnauthenticated } from '../auth/authModel.js';
import { createChoreApi } from '../choreApi.js';
import { createReader } from '../readers/index.js';
import { formatDay } from '../dates.js';
import { assigneeFor, loadFreezerChore } from '../choreModel.js';
import { cn } from '../lib/utils';
import { Celebration } from './Celebration.jsx';

const LoginDialog = lazy(() => import('../auth/LoginDialog.jsx'));
const choreApi = createChoreApi(import.meta.env.VITE_API_BASE_PATH || '/api/v1');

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

// Remount per day (key={today}). "Done" is shared by the household; changing it needs a login.
export function ChoreCard({ today }) {
  const [chore, setChore] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState({ done: false, doneBy: null });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const [loginFor, setLoginFor] = useState(null); // the change waiting for a login: true, false or null
  const [bursts, setBursts] = useState(0);
  const changes = useRef(0); // an answer that was asked for before the latest change is out of date
  const { done, doneBy } = status;

  const readStatus = useCallback(async () => {
    const change = changes.current;
    const next = await choreApi.get(today);
    if (change === changes.current) setStatus(next);
  }, [today]);

  useEffect(() => {
    let live = true;
    Promise.all([loadFreezerChore(createReader(), today), readStatus()])
      .then(([next]) => { if (live) { setChore(next); setError(null); } })
      .catch(err => { if (live) setError(err?.message || 'Unknown error.'); });
    return () => { live = false; };
  }, [today, attempt, readStatus]);

  // The other person may have done it while this page was in the background.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') readStatus().catch(() => {}); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [readStatus]);

  const change = async next => {
    changes.current += 1;
    setSaving(true); setProblem(null);
    try {
      setStatus(await choreApi.setDone(today, next));
      if (next) setBursts(count => count + 1);
    } catch (err) {
      if (isUnauthenticated(err?.status, err?.code)) setLoginFor(next);
      else setProblem(err?.message || 'Could not save it. Try again.');
    } finally { setSaving(false); }
  };
  const onLoggedIn = username => {
    const next = loginFor;
    setLoginFor(null);
    authStore.dispatch({ type: 'logged_in', username });
    void change(next);
  };

  if (error) return <div role="alert" className="text-sm text-slate-600 dark:text-slate-300">Could not load today's chore: {error} <button className="ml-2 min-h-11 underline" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>;
  // Whose turn it is depends only on the date, so the 3D scene starts loading while the chore does.
  const person = assigneeFor(today);
  const { items = [], forDate, hasPlan, cooking } = chore ?? {};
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
          <p className="text-sm text-slate-500 dark:text-slate-400">{!cooking ? `No cooking on ${formatDay(forDate)}. ${person.name} is next, on Sunday.` : items.length > 0 || hasPlan ? `For ${formatDay(forDate)}` : `No plan yet for ${formatDay(forDate)}`}</p>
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
          <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300 empty:hidden">{done ? `Nice work, ${person.name}! Tomorrow is sorted.${doneBy ? ` Marked by ${doneBy}.` : ''}` : ''}</p>
          {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{problem}</p>}
          <button onClick={() => void change(!done)} disabled={saving} aria-pressed={done}
            className={cn('mt-auto self-start min-h-11 px-4 inline-flex items-center gap-2 rounded-lg text-sm font-medium disabled:opacity-60', done ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100' : 'bg-indigo-600 text-white')}>
            <Check size={18} />{done ? 'Done' : 'Mark as done'}
          </button>
        </>}
      </div>}
      {loginFor !== null && <Suspense fallback={null}><LoginDialog onClose={() => setLoginFor(null)} onLoggedIn={onLoggedIn} /></Suspense>}
    </section>
  );
}
