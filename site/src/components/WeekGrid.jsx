import { MealCard } from './MealCard';
import { WeekendCard } from './WeekendCard';
import { MEALS, toCardSlot, WEEKEND_COPY } from '../dayModel.js';

// Map shorthand days to full names
const DAYS = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday'
};

export function WeekGrid({ plan, onSelect, highlightIds, onSwap = null, today = null, carbsByRecipe = null, onChangeCarb = null }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
      {Object.keys(DAYS).map(day => (
        <div key={day} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-full transition-colors duration-200">
          <div className="bg-slate-50 dark:bg-slate-800/50 px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="font-bold text-slate-700 dark:text-slate-200">{DAYS[day]}</span>
            <span className="text-xs text-slate-400 uppercase font-mono">{day}</span>
          </div>

          <div className="p-4 space-y-4 flex-1 flex flex-col">
            {WEEKEND_COPY[day] ? (
              <WeekendCard day={day} />
            ) : (
              MEALS.map(meal => {
                const dto = plan.slots.find(s => s.day === day && s.meal === meal);
                if (!dto) return null;
                const slot = toCardSlot(dto);

                return (
                  <MealCard
                    key={`${day}-${meal}`}
                    slot={slot}
                    highlighted={highlightIds?.has(dto.assignment_id)}
                    onClick={() => onSelect(slot)}
                    onSwap={onSwap && today && dto.date >= today ? () => onSwap(slot) : null}
                    carbChoices={meal === 'lunch' ? carbsByRecipe?.get(dto.recipe_id) ?? null : null}
                    onChangeCarb={onChangeCarb && today && dto.date >= today ? () => onChangeCarb(slot) : null}
                  />
                );
              })
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
