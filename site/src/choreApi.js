// Whether today's chore is done, shared by the household. Home (API-mode) app only.
import { ReaderError, normalizeError } from './readers/shared.js';

export function createChoreApi(base = '/api/v1') {
  const path = date => `${base.replace(/\/$/, '')}/chores/freezer/${encodeURIComponent(date)}`;
  async function request(method, date) {
    let response;
    try { response = await fetch(path(date), { method, cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } }); }
    catch { throw new ReaderError('source_unavailable', 'The home app could not be reached.'); }
    let body;
    try { body = await response.json(); } catch { throw new ReaderError('source_unavailable', `The home app could not be reached (${response.status}).`); }
    if (!response.ok) {
      const error = normalizeError(body?.error?.code, body?.error?.message || `Request failed (${response.status}).`, body?.error?.details);
      error.status = response.status;
      throw error;
    }
    if (body?.date !== date || typeof body.done !== 'boolean') throw new ReaderError('source_invalid', 'The home app returned an invalid chore.');
    return { done: body.done, doneBy: body.done_by ?? null };
  }
  return {
    get: date => request('GET', date),
    setDone: (date, done) => request(done ? 'PUT' : 'DELETE', date),
  };
}
