import { randomInt } from 'node:crypto'

const digits = (count: number) => Array.from({ length: count }, () => randomInt(10)).join('')
const letters = (count: number) =>
  Array.from({ length: count }, (_, i) => String.fromCharCode((i === 0 ? 65 : 97) + randomInt(26))).join('')

/**
 * A customer that no earlier run created: e2e data stays in the dev database.
 * The mobile's last 4 digits start with 0, so searching them cannot match the start
 * of a mobile (always 6–9) or a slip number (1745 and up).
 */
export function randomCustomer(prefix: string) {
  const mobile = `98${digits(4)}0${digits(3)}`
  const nameToken = letters(5)
  return {
    mobile,
    formatted: `${mobile.slice(0, 5)} ${mobile.slice(5)}`,
    nameToken,
    name: `${prefix} ${nameToken}`,
  }
}
