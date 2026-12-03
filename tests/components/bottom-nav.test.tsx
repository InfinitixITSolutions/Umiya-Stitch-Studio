import { render, screen } from '@testing-library/react'
import { BottomNav } from '@/components/bottom-nav'

const pathname = vi.hoisted(() => ({ current: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }))

it.each(['/', '/settings', '/customers/a1', '/orders/o1'])('shows the nav on %s', (path) => {
  pathname.current = path
  render(<BottomNav />)
  expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
})

it.each(['/orders/new', '/orders/o1/edit'])('hides the nav on the order form %s (it has its own bottom bar)', (path) => {
  pathname.current = path
  render(<BottomNav />)
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
})
