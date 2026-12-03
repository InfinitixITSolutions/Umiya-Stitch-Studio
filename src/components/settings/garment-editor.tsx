'use client'

import { useState } from 'react'
import { Archive, ArrowDown, ArrowUp, Pencil, RotateCcw } from 'lucide-react'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { FieldForm } from '@/components/settings/field-form'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import type { ActionResult } from '@/lib/action-result'
import type { FieldDef } from '@/lib/garments'
import { saveOrToast } from '@/lib/save'
import { describeField, moveId, validateGarmentName, type FieldDraft } from '@/lib/settings'

export type SettingsField = FieldDef & { archived: boolean }

export type GarmentEditorProps = {
  garment: { id: string; name: string }
  /** Names of every other garment, archived included. */
  otherGarmentNames: string[]
  fields: SettingsField[]
  onRename: (name: string) => Promise<ActionResult<null>>
  onReorderFields: (ids: string[]) => Promise<ActionResult<null>>
  onAddField: (field: FieldDraft) => Promise<ActionResult<{ id: string }>>
  /** The type in `field` is always the field's existing type. */
  onUpdateField: (id: string, field: FieldDraft) => Promise<ActionResult<null>>
  onArchiveField: (id: string) => Promise<ActionResult<null>>
  onRestoreField: (id: string) => Promise<ActionResult<null>>
}

const iconButton =
  'flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted disabled:opacity-25'

/** Settings → Garments → one garment: rename it, and add / edit / reorder / archive its measurement fields. */
export function GarmentEditor(props: GarmentEditorProps) {
  const { garment, otherGarmentNames, fields } = props
  const active = fields.filter((f) => !f.archived)
  const archived = fields.filter((f) => f.archived)

  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(garment.name)
  const [nameError, setNameError] = useState<string | null>(null)
  /** 'new' = adding a field; an id = editing that field. */
  const [editing, setEditing] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState<SettingsField | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const rename = async () => {
    const check = validateGarmentName(name, otherGarmentNames)
    if (!check.ok) return setNameError(check.error)
    setPending(true)
    const result = await saveOrToast(() => props.onRename(check.name))
    setPending(false)
    if (result.ok) setRenaming(false)
  }

  const saveField = async (draft: FieldDraft) => {
    setPending(true)
    const id = editing
    const result =
      id === 'new'
        ? await saveOrToast(() => props.onAddField(draft))
        : await saveOrToast(() => props.onUpdateField(id!, draft))
    setPending(false)
    if (result.ok) setEditing(null)
  }

  const move = (id: string, dir: 'up' | 'down') =>
    saveOrToast(() => props.onReorderFields(moveId(active.map((f) => f.id), id, dir)))

  const form = (initial?: SettingsField) => (
    <FieldForm
      garmentName={garment.name}
      existingLabels={fields.filter((f) => f.id !== initial?.id).map((f) => f.label)}
      initial={initial}
      pending={pending}
      onSave={(draft) => void saveField(draft)}
      onCancel={() => setEditing(null)}
    />
  )

  return (
    <div className="space-y-6">
      {renaming ? (
        <form
          noValidate
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void rename()
          }}
        >
          <label htmlFor="garment-name" className="text-base font-medium">Garment name</label>
          <input
            id="garment-name"
            autoFocus
            value={name}
            aria-invalid={nameError ? true : undefined}
            className="h-12 w-full rounded-lg border px-3 text-lg font-semibold outline-none focus:ring-2 focus:ring-slate-700 aria-invalid:border-destructive"
            onChange={(e) => {
              setName(e.target.value)
              setNameError(null)
            }}
          />
          {nameError && <p className="text-sm font-medium text-destructive">{nameError}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-12 flex-1 text-base"
              onClick={() => { setRenaming(false); setName(garment.name); setNameError(null) }}>
              Cancel
            </Button>
            <SubmitButton pending={pending} className="flex-1">Save name</SubmitButton>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <h1 className="min-w-0 truncate text-2xl font-bold">{garment.name}</h1>
          <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => setRenaming(true)}>
            <Pencil className="size-4" aria-hidden /> Rename
          </Button>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {`Measurement fields (${active.length})`}
        </h2>
        <ul className="space-y-2">
          {active.map((f, i) =>
            editing === f.id ? (
              <li key={f.id}>{form(f)}</li>
            ) : (
              <li key={f.id} className="flex items-center gap-1 rounded-xl border bg-background pr-1">
                <button
                  type="button"
                  aria-label={`Edit ${f.label}`}
                  className="flex min-h-14 min-w-0 flex-1 flex-col items-start justify-center px-4 py-2 text-left active:bg-muted"
                  onClick={() => setEditing(f.id)}
                >
                  <span className="block w-full truncate text-base font-semibold">{f.label}</span>
                  <span className="block text-sm text-muted-foreground">{describeField(f)}</span>
                </button>
                <button type="button" aria-label={`Move ${f.label} up`} disabled={i === 0} className={iconButton} onClick={() => move(f.id, 'up')}>
                  <ArrowUp className="size-5" aria-hidden />
                </button>
                <button type="button" aria-label={`Move ${f.label} down`} disabled={i === active.length - 1} className={iconButton}
                  onClick={() => move(f.id, 'down')}>
                  <ArrowDown className="size-5" aria-hidden />
                </button>
                <button type="button" aria-label={`Archive ${f.label}`} className={iconButton} onClick={() => setConfirm(f)}>
                  <Archive className="size-5" aria-hidden />
                </button>
              </li>
            ),
          )}
        </ul>

        {editing === 'new' ? (
          form()
        ) : (
          <Button type="button" variant="outline" className="h-12 w-full border-dashed text-base" onClick={() => setEditing('new')}>
            + Add field
          </Button>
        )}
      </section>

      {archived.length > 0 && (
        <div className="space-y-2">
          <button type="button" className="h-11 text-base font-medium text-muted-foreground underline" onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
          </button>
          {showArchived && (
            <ul className="divide-y rounded-xl border border-dashed">
              {archived.map((f) => (
                <li key={f.id} className="flex min-h-14 items-center justify-between gap-2 px-4">
                  <span className="min-w-0 text-base text-muted-foreground">
                    {f.label} <span className="text-sm">· {describeField(f)}</span>
                  </span>
                  <Button type="button" variant="outline" className="h-11 shrink-0" aria-label={`Restore ${f.label}`}
                    onClick={() => saveOrToast(() => props.onRestoreField(f.id))}>
                    <RotateCcw className="size-4" aria-hidden /> Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmSheet
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm ? `Archive ${confirm.label}?` : ''}
        message="It won't show when measuring. Saved measurements keep it. You can restore it later."
        confirmLabel="Archive"
        destructive
        onConfirm={() => confirm && void saveOrToast(() => props.onArchiveField(confirm.id))}
      />
    </div>
  )
}
