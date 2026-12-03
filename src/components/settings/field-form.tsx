'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import type { FieldDef, FieldType } from '@/lib/garments'
import { FIELD_TYPE_LABEL, validateField, type FieldDraft } from '@/lib/settings'
import { cn } from '@/lib/utils'

type Props = {
  garmentName: string
  /** Labels of the garment's other fields, archived included. */
  existingLabels: string[]
  /** Editing an existing field; omitted when adding. */
  initial?: FieldDef
  pending: boolean
  onSave: (field: FieldDraft) => void
  onCancel: () => void
}

const TYPES: FieldType[] = ['number', 'text', 'choice']
const HINT: Record<FieldType, string> = {
  number: 'Inches with ¼ ½ ¾ and + for loose, e.g. 39½+',
  text: 'Any words, e.g. "Double stitch"',
  choice: 'Tap one option, e.g. Chinese / Regular',
}
const inputClass =
  'h-12 w-full rounded-lg border bg-background px-3 text-base outline-none focus:ring-2 focus:ring-slate-700 aria-invalid:border-destructive'

/** Add or edit one measurement field. The type is picked once: saved values depend on it. */
export function FieldForm({ garmentName, existingLabels, initial, pending, onSave, onCancel }: Props) {
  const [label, setLabel] = useState(initial?.label ?? '')
  const [type, setType] = useState<FieldType>(initial?.type ?? 'number')
  const [choices, setChoices] = useState<string[]>(initial?.choices ?? [])
  const [newOption, setNewOption] = useState('')
  const [error, setError] = useState<string | null>(null)

  const addOption = () => {
    const c = newOption.trim()
    if (c && !choices.some((x) => x.toLowerCase() === c.toLowerCase())) setChoices([...choices, c])
    setNewOption('')
    setError(null)
  }

  const save = () => {
    const check = validateField({ label, type, choices: type === 'choice' ? choices : null }, existingLabels, garmentName)
    if (!check.ok) return setError(check.error)
    onSave(check.field)
  }

  return (
    <form
      noValidate
      className="space-y-4 rounded-xl border-2 border-slate-700 bg-background p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor="field-label" className="text-base font-medium">Field name</label>
        <input
          id="field-label"
          autoFocus
          value={label}
          placeholder="e.g. Hip"
          aria-invalid={error ? true : undefined}
          className={inputClass}
          onChange={(e) => {
            setLabel(e.target.value)
            setError(null)
          }}
        />
      </div>

      {initial ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{FIELD_TYPE_LABEL[type]}</span> · Type can&apos;t be changed. To
          change it, archive this field and add a new one.
        </p>
      ) : (
        <div className="space-y-1.5">
          <p className="text-base font-medium">Type</p>
          <div className="grid grid-cols-3 gap-2">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                className={cn(
                  'h-12 rounded-full border text-base font-medium',
                  type === t ? 'border-slate-800 bg-slate-800 text-white' : 'bg-background',
                )}
                onClick={() => {
                  setType(t)
                  setError(null)
                }}
              >
                {FIELD_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{HINT[type]}</p>
        </div>
      )}

      {type === 'choice' && (
        <div className="space-y-2">
          <p className="text-base font-medium">Options</p>
          {choices.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {choices.map((c) => (
                <li key={c} className="flex h-10 items-center gap-1 rounded-full bg-slate-100 pl-4 pr-1 text-base">
                  {c}
                  <button
                    type="button"
                    aria-label={`Remove ${c}`}
                    className="flex size-8 items-center justify-center rounded-full text-muted-foreground active:bg-slate-200"
                    onClick={() => setChoices(choices.filter((x) => x !== c))}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input
              aria-label="New option"
              value={newOption}
              placeholder="Type an option"
              enterKeyHint="done"
              className={inputClass}
              onChange={(e) => setNewOption(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addOption()
                }
              }}
            />
            <Button type="button" variant="outline" className="h-12 shrink-0 text-base" onClick={addOption}>
              Add option
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-12 flex-1 text-base" onClick={onCancel}>
          Cancel
        </Button>
        <SubmitButton pending={pending} className="flex-1">Save field</SubmitButton>
      </div>
    </form>
  )
}
