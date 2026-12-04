import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <p className="text-lg font-semibold">Not found</p>
      <p className="text-muted-foreground">This customer or order does not exist, or was removed.</p>
      <Link href="/" className="mt-3 px-4 py-3 font-medium text-primary">
        Go to Home
      </Link>
    </main>
  )
}
