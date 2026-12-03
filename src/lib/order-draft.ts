import type { OrderInput } from '@/lib/order-schema'

/** An unsaved order survives a reload or a failed save, per customer account. */
const key = (accountId: string) => `umiya:order-draft:${accountId}:v1`

const browserStorage = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage)

export function saveDraft(accountId: string, draft: OrderInput, storage = browserStorage()): void {
  storage?.setItem(key(accountId), JSON.stringify(draft))
}

export function loadDraft(accountId: string, storage = browserStorage()): OrderInput | null {
  const raw = storage?.getItem(key(accountId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as OrderInput
  } catch {
    return null
  }
}

export function clearDraft(accountId: string, storage = browserStorage()): void {
  storage?.removeItem(key(accountId))
}
