/** A save that did not happen: a message for the form, per-field messages, and any ids the form needs. */
export type ActionFailure = {
  ok: false
  error: string
  fieldErrors?: Record<string, string>
  meta?: Record<string, string>
}

/** What every server action returns: data, or an error the form can show. */
export type ActionResult<T> = { ok: true; data: T } | ActionFailure

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data }
}

export function fail(error: string, fieldErrors?: Record<string, string>, meta?: Record<string, string>): ActionFailure {
  return { ok: false, error, ...(fieldErrors && { fieldErrors }), ...(meta && { meta }) }
}

/** The first message for each field, from a failed schema check (Zod issues). */
export function fieldErrorsOf(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues) fieldErrors[String(issue.path[0] ?? 'form')] ??= issue.message
  return fieldErrors
}

/** Shown when a save did not reach the server or the server failed. */
/** Zod issues → the first message for each full path, such as "items.0.ratePaise". */
export function fieldErrorsByPath(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || 'form'
    errors[key] ??= issue.message
  }
  return errors
}

export const NOT_SAVED_MESSAGE = 'Not saved. Check internet and try again.'

/** Shown when the session ended while a form was open; what was typed stays on screen. */
export const LOGGED_OUT_MESSAGE = 'You were logged out. Log in again, then save.'
