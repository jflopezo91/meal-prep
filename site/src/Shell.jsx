import { useEffect, useState } from 'react';
import { House, Utensils } from 'lucide-react';
import App from './App.jsx';
import { HomeView } from './components/HomeView';
import { cn } from './lib/utils';
import { HOME, MEAL_PREP, ROUTE_HASH, routeFromHash } from './routes.js';

const LINKS = [
  { route: HOME, label: 'Home', icon: House },
  { route: MEAL_PREP, label: 'Meal Prep', icon: Utensils },
];

function readTheme() {
  try { const saved = window.localStorage.getItem('theme'); if (saved === 'light' || saved === 'dark') return saved; } catch { /* browser storage may be disabled */ }
  try { if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'; } catch { /* optional browser feature */ }
  return 'light';
}

// A left sidebar (icons only on medium screens); on phones, a row above the page.
function Navigation({ route }) {
  return (
    <nav aria-label="Main" className="flex gap-1 p-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 md:flex-col md:shrink-0 md:sticky md:top-0 md:h-screen md:w-16 md:border-b-0 md:border-r xl:w-48 xl:p-3 transition-colors duration-200">
      {LINKS.map(({ route: target, label, icon }) => {
        const Icon = icon;
        return (
          <a key={target} href={ROUTE_HASH[target]} aria-current={route === target ? 'page' : undefined} title={label}
            className={cn('flex-1 md:flex-none min-h-11 px-3 inline-flex items-center justify-center xl:justify-start gap-3 rounded-lg text-sm font-medium transition-colors',
              route === target ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800')}>
            <Icon size={20} className="shrink-0" /><span className="md:sr-only xl:not-sr-only">{label}</span>
          </a>
        );
      })}
    </nav>
  );
}

export default function Shell() {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash));
  // Once opened, Meal Prep stays mounted: a plan under review or ticked weeks survive a visit to Home.
  const [mealPrepOpened, setMealPrepOpened] = useState(route === MEAL_PREP);
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    const onHashChange = () => {
      const next = routeFromHash(window.location.hash);
      setRoute(next);
      if (next === MEAL_PREP) setMealPrepOpened(true);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try { window.localStorage.setItem('theme', theme); } catch { /* browser storage may be disabled */ }
  }, [theme]);
  const toggleTheme = () => setTheme(previous => (previous === 'light' ? 'dark' : 'light'));

  return (
    <div className="min-h-screen md:flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      <Navigation route={route} />
      <div className="flex-1 min-w-0">
        {route === HOME && <HomeView theme={theme} onToggleTheme={toggleTheme} />}
        {mealPrepOpened && <div hidden={route !== MEAL_PREP}><App theme={theme} onToggleTheme={toggleTheme} /></div>}
      </div>
    </div>
  );
}
