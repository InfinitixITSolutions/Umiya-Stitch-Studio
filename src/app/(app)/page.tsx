import { BrandHeader } from '@/components/page-header'
import { Input } from '@/components/ui/input'

// Temporary home: replaced by the live search and due list in Task 9.
export default function Home() {
  return (
    <>
      <BrandHeader />
      <main className="px-4 pb-6">
        <Input type="search" aria-label="Search" placeholder="Search mobile, name or slip no." />
      </main>
    </>
  )
}
