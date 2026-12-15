import { ORDERS_PAGE_SIZE, ordersHref, parseOrderFilter, parseOrderLimit, statusesOf } from '@/lib/order-list'

describe('parseOrderFilter', () => {
  it('knows the four filters, and falls back to All for anything else', () => {
    expect(parseOrderFilter('open')).toBe('open')
    expect(parseOrderFilter('delivered')).toBe('delivered')
    expect(parseOrderFilter('cancelled')).toBe('cancelled')
    expect(parseOrderFilter('all')).toBe('all')
    expect(parseOrderFilter(undefined)).toBe('all')
    expect(parseOrderFilter('Delivered')).toBe('all')
    expect(parseOrderFilter('booked; drop table orders')).toBe('all')
    expect(parseOrderFilter(['open', 'delivered'])).toBe('all')
  })
})

describe('statusesOf', () => {
  it('maps a filter to the order statuses it shows', () => {
    expect(statusesOf('all')).toEqual(['booked', 'ready', 'delivered', 'cancelled'])
    expect(statusesOf('open')).toEqual(['booked', 'ready'])
    expect(statusesOf('delivered')).toEqual(['delivered'])
    expect(statusesOf('cancelled')).toEqual(['cancelled'])
  })
})

describe('parseOrderLimit', () => {
  it('starts at one page of 30', () => {
    expect(ORDERS_PAGE_SIZE).toBe(30)
    expect(parseOrderLimit(undefined)).toBe(30)
  })

  it('takes whole pages, never fewer than one or more than the cap', () => {
    expect(parseOrderLimit('60')).toBe(60)
    expect(parseOrderLimit('90')).toBe(90)
    // Anything between pages snaps down to a whole page.
    expect(parseOrderLimit('75')).toBe(60)
    expect(parseOrderLimit('5')).toBe(30)
    expect(parseOrderLimit('0')).toBe(30)
    expect(parseOrderLimit('-30')).toBe(30)
    expect(parseOrderLimit('99999999')).toBe(1500)
  })

  it('ignores a limit that is not a plain number', () => {
    expect(parseOrderLimit('abc')).toBe(30)
    expect(parseOrderLimit('60abc')).toBe(30)
    expect(parseOrderLimit('6e1')).toBe(30)
    expect(parseOrderLimit('')).toBe(30)
    expect(parseOrderLimit(['60', '90'])).toBe(30)
  })
})

describe('ordersHref', () => {
  it('leaves out what is the default', () => {
    expect(ordersHref('all', 30)).toBe('/orders')
    expect(ordersHref('open', 30)).toBe('/orders?filter=open')
    expect(ordersHref('all', 60)).toBe('/orders?limit=60')
    expect(ordersHref('delivered', 90)).toBe('/orders?filter=delivered&limit=90')
  })
})
