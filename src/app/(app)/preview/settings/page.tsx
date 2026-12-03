'use client'
// TEMPORARY preview with in-memory sample data — not committed; Task 13 wires the real page.
import { useState } from 'react'
import { GarmentList } from '@/components/settings/garment-list'
import type { GarmentSummary } from '@/lib/settings'

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
const start: GarmentSummary[] = [
  ['Shirt', 8], ['Pant', 7], ['Blazer', 9], ['Koti', 6], ['Kurta', 7], ['Jodhpuri', 9], ['Indo-western', 8], ['Safari', 10],
].map(([name, n]) => ({ id: `g-${String(name).toLowerCase()}`, name: String(name), fieldCount: Number(n), archived: false }))
start.push({ id: 'g-sherwani', name: 'Sherwani', fieldCount: 5, archived: true })

export default function SettingsPreview() {
  const [garments, setGarments] = useState(start)
  const set = (id: string, archived: boolean) => setGarments((gs) => gs.map((g) => (g.id === id ? { ...g, archived } : g)))
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <GarmentList
        garments={garments}
        onReorder={(ids) => {
          setGarments((gs) => [...ids.map((id) => gs.find((g) => g.id === id)!), ...gs.filter((g) => !ids.includes(g.id))])
          return ok(null)
        }}
        onAdd={(name) => {
          const id = `g-${Date.now()}`
          setGarments((gs) => [...gs.filter((g) => !g.archived), { id, name, fieldCount: 0, archived: false }, ...gs.filter((g) => g.archived)])
          return ok({ id })
        }}
        onArchive={(id) => (set(id, true), ok(null))}
        onRestore={(id) => (set(id, false), ok(null))}
      />
    </div>
  )
}
