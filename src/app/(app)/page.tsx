import { Input } from '@/components/ui/input'

// Temporary home: replaced by the live search and due list in Task 9.
export default function Home() {
  return (
    <main className="p-4">
      <Input type="search" aria-label="Search" placeholder="Search mobile, name or slip no." />
    </main>
  )
}
