import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action-result'

export const NOT_SAVED = 'Not saved. Check internet and try again.'

/** Run a save; on failure (error result or thrown network error) show the standard toast. */
export async function saveOrToast<T>(save: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  let result: ActionResult<T>
  try {
    result = await save()
  } catch {
    result = { ok: false, error: 'network' }
  }
  if (!result.ok) toast.error((result.fieldErrors && Object.values(result.fieldErrors)[0]) ?? NOT_SAVED)
  return result
}
