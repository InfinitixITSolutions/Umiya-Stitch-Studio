/** Gujarati (૦–૯) and Devanagari (०–९) digits are read as 0–9. */
export function toAsciiDigits(s: string): string {
  return s.replace(/[૦-૯०-९]/g, (d) => {
    const code = d.charCodeAt(0)
    return String(code >= 0x0ae6 ? code - 0x0ae6 : code - 0x0966)
  })
}
