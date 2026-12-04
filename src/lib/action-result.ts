/** What every server action returns: data, or an error the form can show. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data }
}

export function fail(error: string, fieldErrors?: Record<string, string>): { ok: false; error: string; fieldErrors?: Record<string, string> } {
  return fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error }
}

/** Shown when a save did not reach the server or the server failed. */
export const NOT_SAVED_MESSAGE = 'Not saved. Check internet and try again.'
