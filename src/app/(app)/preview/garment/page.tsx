'use client'
// TEMPORARY preview with in-memory sample data — not committed; Task 13 wires the real page.
import { useState } from 'react'
import { GarmentEditor, type SettingsField } from '@/components/settings/garment-editor'

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
const n = (id: string, label: string): SettingsField => ({ id, label, type: 'number', choices: null, archived: false })
const start: SettingsField[] = [
  n('k-len', 'Length'), n('k-sho', 'Shoulder'), n('k-che', 'Chest'), n('k-sto', 'Stomach'), n('k-sea', 'Seat'),
  { id: 'k-col', label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'], archived: false },
  { id: 'k-old', label: 'Lining note', type: 'text', choices: null, archived: true },
]

export default function GarmentPreview() {
  const [name, setName] = useState('Koti')
  const [fields, setFields] = useState(start)
  const patch = (id: string, p: Partial<SettingsField>) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...p } : f)))
  return (
    <GarmentEditor
      key={name}
      garment={{ id: 'g-koti', name }}
      otherGarmentNames={['Shirt', 'Pant', 'Blazer', 'Kurta', 'Jodhpuri', 'Indo-western', 'Safari', 'Sherwani']}
      fields={fields}
      onRename={(v) => (setName(v), ok(null))}
      onReorderFields={(ids) => {
        setFields((fs) => [...ids.map((id) => fs.find((f) => f.id === id)!), ...fs.filter((f) => !ids.includes(f.id))])
        return ok(null)
      }}
      onAddField={(d) => {
        const id = `f-${Date.now()}`
        setFields((fs) => [...fs, { id, ...d, archived: false }])
        return ok({ id })
      }}
      onUpdateField={(id, d) => (patch(id, d), ok(null))}
      onArchiveField={(id) => (patch(id, { archived: true }), ok(null))}
      onRestoreField={(id) => (patch(id, { archived: false }), ok(null))}
    />
  )
}
