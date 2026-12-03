export type SearchQuery = { kind: 'digits' | 'text' | 'empty'; value: string }

/** Digits search mobile numbers and slip numbers; anything else searches names. */
export function classifyQuery(raw: string): SearchQuery {
  const text = raw.trim()
  if (/^[\d\s+-]+$/.test(text)) {
    const digits = text.replace(/^\+91/, '').replace(/\D/g, '')
    return digits ? { kind: 'digits', value: digits } : { kind: 'empty', value: '' }
  }
  return text ? { kind: 'text', value: text } : { kind: 'empty', value: '' }
}
