import { Sun } from 'lucide-react';
import { WEEKEND_COPY } from '../dayModel.js';

export function WeekendCard({ day }) {
  const copy = WEEKEND_COPY[day];
  return (
    <div className="flex-1 rounded-2xl border border-dashed border-amber-300/80 dark:border-amber-700/60 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 dark:from-amber-950/40 dark:via-orange-950/30 dark:to-rose-950/30 p-5 flex flex-col justify-between min-h-[220px]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-700 dark:text-amber-300">
          {copy.badge}
        </span>
        <div className="rounded-full bg-white/80 dark:bg-slate-900/60 p-2 text-amber-500 dark:text-amber-300 shadow-sm">
          <Sun size={18} />
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-xl font-bold text-slate-900 dark:text-white">{copy.title}</h3>
        <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{copy.description}</p>
      </div>
    </div>
  );
}
