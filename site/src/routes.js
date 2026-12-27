// Hash routes, so links and the back button work the same on the home server and on static hosting.
export const HOME = 'home';
export const MEAL_PREP = 'meal-prep';
export const ROUTE_HASH = { [HOME]: '#/', [MEAL_PREP]: '#/meal-prep' };

export function routeFromHash(hash) {
  return hash === ROUTE_HASH[MEAL_PREP] ? MEAL_PREP : HOME;
}
