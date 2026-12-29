import { render, screen, within } from '@testing-library/react'
import { OrderList } from '@/components/order-list'
import { formatShortDate, todayIso } from '@/lib/dates'
import type { ListedOrder } from '@/lib/order-list'

function order(over: Partial<ListedOrder> = {}): ListedOrder {
  return {
    orderId: 'o-1',
    slipNo: 1747,
    accountId: 'a-1',
    mobile: '9825012345',
    names: ['Maitray Upadhyay'],
    bookingDate: '2026-12-03',
    deliveryDate: '2026-12-10',
    status: 'booked',
    totalPaise: 50000,
    paidPaise: 0,
    ...over,
  }
}

const show = (props: Partial<React.ComponentProps<typeof OrderList>> = {}) =>
  render(<OrderList orders={[]} filter="all" hasMore={false} limit={30} {...props} />)

describe('OrderList rows', () => {
  it('links each order to its page, with slip number, customer and what is left to pay', () => {
    show({ orders: [order(), order({ orderId: 'o-2', slipNo: 1746, names: ['Dhairya Kotadiya', 'Son Name'], status: 'ready', paidPaise: 50000 })] })

    const rows = within(screen.getByRole('list', { name: 'Orders' })).getAllByRole('link')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveAttribute('href', '/orders/o-1')
    expect(rows[0]).toHaveTextContent('#1747')
    expect(rows[0]).toHaveTextContent('Maitray Upadhyay')
    expect(rows[0]).toHaveTextContent('₹500 due')
    expect(rows[1]).toHaveAttribute('href', '/orders/o-2')
    expect(rows[1]).toHaveTextContent('Dhairya Kotadiya, Son Name')
    expect(rows[1]).toHaveTextContent('Paid')
  })

  it('says the status of every order, so delivered ones are told apart from open ones', () => {
    show({
      orders: [
        order({ orderId: 'a', status: 'booked' }),
        order({ orderId: 'b', status: 'ready' }),
        order({ orderId: 'c', status: 'delivered' }),
        order({ orderId: 'd', status: 'cancelled' }),
      ],
    })
    const rows = within(screen.getByRole('list', { name: 'Orders' })).getAllByRole('link')
    expect(rows[0]).toHaveTextContent('Booked')
    expect(rows[1]).toHaveTextContent('Ready')
    expect(rows[2]).toHaveTextContent('Delivered')
    expect(rows[3]).toHaveTextContent('Cancelled')
  })

  it('shows the delivery date while open, and the booking date once finished', () => {
    show({
      orders: [
        order({ orderId: 'open', status: 'ready', bookingDate: '2026-12-03', deliveryDate: '2026-12-10' }),
        order({ orderId: 'done', status: 'delivered', bookingDate: '2026-11-20', deliveryDate: '2026-11-27' }),
      ],
    })
    const [open, done] = within(screen.getByRole('list', { name: 'Orders' })).getAllByRole('link')
    // Short dates, so they fit beside the status and the amount: "10 Dec", with the year only for an older year.
    expect(open).toHaveTextContent(`Due ${formatShortDate('2026-12-10')}`)
    expect(done).toHaveTextContent(`Booked ${formatShortDate('2026-11-20')}`)
  })

  it('adds the year to a date from an earlier year, so an old order is not mistaken for a recent one', () => {
    const lastYear = `${Number(todayIso().slice(0, 4)) - 1}-11-20`
    show({ orders: [order({ status: 'delivered', bookingDate: lastYear })] })
    expect(within(screen.getByRole('list', { name: 'Orders' })).getByRole('link')).toHaveTextContent(`Booked 20 Nov ${lastYear.slice(0, 4)}`)
  })

  it('leaves the amount off a cancelled order', () => {
    show({ orders: [order({ status: 'cancelled' })] })
    const row = within(screen.getByRole('list', { name: 'Orders' })).getByRole('link')
    expect(row).toHaveTextContent('Cancelled')
    expect(row).not.toHaveTextContent('due')
    expect(row).not.toHaveTextContent('Paid')
  })

  it('says the amount is not set on an order with no price, not that it is paid', () => {
    show({ orders: [order({ totalPaise: 0, paidPaise: 0 })] })
    const row = within(screen.getByRole('list', { name: 'Orders' })).getByRole('link')
    expect(row).toHaveTextContent('Amount not set')
    expect(row).not.toHaveTextContent('Paid')
  })

  it('does not call an advance on an order with no price a refund', () => {
    show({ orders: [order({ totalPaise: 0, paidPaise: 50000 })] })
    const row = within(screen.getByRole('list', { name: 'Orders' })).getByRole('link')
    expect(row).toHaveTextContent('Amount not set')
    expect(row).not.toHaveTextContent('Refund due')
  })

  it('has a name to show even when an order has no people on it', () => {
    show({ orders: [order({ names: [] })] })
    expect(within(screen.getByRole('list', { name: 'Orders' })).getByRole('link')).toHaveTextContent('98250 12345')
  })
})

describe('OrderList filters', () => {
  it('has All, Open, Delivered and Cancelled, each a link to its own page of results', () => {
    show()
    const bar = screen.getByRole('navigation', { name: 'Filter orders' })
    expect(within(bar).getAllByRole('link').map((link) => link.textContent)).toEqual(['All', 'Open', 'Delivered', 'Cancelled'])
    expect(within(bar).getByRole('link', { name: 'All' })).toHaveAttribute('href', '/orders')
    expect(within(bar).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/orders?filter=open')
    expect(within(bar).getByRole('link', { name: 'Delivered' })).toHaveAttribute('href', '/orders?filter=delivered')
    expect(within(bar).getByRole('link', { name: 'Cancelled' })).toHaveAttribute('href', '/orders?filter=cancelled')
  })

  it('marks the filter being shown, and only that one', () => {
    show({ filter: 'delivered' })
    const bar = screen.getByRole('navigation', { name: 'Filter orders' })
    expect(within(bar).getByRole('link', { name: 'Delivered' })).toHaveAttribute('aria-current', 'page')
    expect(within(bar).getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1)
  })

  it('starts a filter over at the first page', () => {
    show({ filter: 'all', limit: 90 })
    const bar = screen.getByRole('navigation', { name: 'Filter orders' })
    expect(within(bar).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/orders?filter=open')
  })
})

describe('OrderList paging', () => {
  it('offers Show more, which asks for one more page of the same filter', () => {
    show({ orders: [order()], hasMore: true, filter: 'delivered', limit: 30 })
    expect(screen.getByRole('link', { name: 'Show more' })).toHaveAttribute('href', '/orders?filter=delivered&limit=60')
  })

  it('asks for the page after the one on screen', () => {
    show({ orders: [order()], hasMore: true, filter: 'all', limit: 90 })
    expect(screen.getByRole('link', { name: 'Show more' })).toHaveAttribute('href', '/orders?limit=120')
  })

  it('has no Show more once everything is listed', () => {
    show({ orders: [order()], hasMore: false })
    expect(screen.queryByRole('link', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('says how many are shown', () => {
    show({ orders: [order(), order({ orderId: 'o-2' })], hasMore: true })
    expect(screen.getByText('Showing 2 orders')).toBeInTheDocument()
  })
})

describe('OrderList with nothing to show', () => {
  it.each([
    ['all', 'No orders yet.'],
    ['open', 'No open orders. All caught up.'],
    ['delivered', 'No delivered orders yet.'],
    ['cancelled', 'No cancelled orders.'],
  ] as const)('says so for %s, and shows no list', (filter, message) => {
    show({ filter })
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Orders' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('still lets you switch filter', () => {
    show({ filter: 'delivered' })
    expect(screen.getByRole('link', { name: 'All' })).toBeInTheDocument()
  })
})
