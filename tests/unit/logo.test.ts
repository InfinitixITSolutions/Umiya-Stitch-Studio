import { describe, expect, it } from 'vitest'
import { fitInside } from '@/lib/logo-image'
import { logoSchema, MAX_LOGO_CHARS } from '@/lib/settings-schema'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

describe('logoSchema', () => {
  it('takes a small PNG, JPEG or WebP picture, or no logo', () => {
    expect(logoSchema.safeParse(PIXEL).success).toBe(true)
    expect(logoSchema.safeParse(PIXEL.replace('png', 'jpeg')).success).toBe(true)
    expect(logoSchema.safeParse(PIXEL.replace('png', 'webp')).success).toBe(true)
    expect(logoSchema.safeParse(null).success).toBe(true)
  })

  it('refuses anything else, such as a script in an SVG or a link', () => {
    expect(logoSchema.safeParse(PIXEL.replace('png', 'svg+xml')).success).toBe(false)
    expect(logoSchema.safeParse('https://example.com/logo.png').success).toBe(false)
    expect(logoSchema.safeParse('data:text/html;base64,PHNjcmlwdD4=').success).toBe(false)
    expect(logoSchema.safeParse('').success).toBe(false)
  })

  it('refuses a picture that is too big', () => {
    expect(logoSchema.safeParse(`data:image/png;base64,${'A'.repeat(MAX_LOGO_CHARS)}`).success).toBe(false)
  })
})

describe('fitInside', () => {
  it('shrinks the longest side to the limit and keeps the shape', () => {
    expect(fitInside(1600, 800, 320)).toEqual({ width: 320, height: 160 })
    expect(fitInside(500, 1000, 320)).toEqual({ width: 160, height: 320 })
  })

  it('never enlarges a small picture', () => {
    expect(fitInside(100, 50, 320)).toEqual({ width: 100, height: 50 })
  })
})
