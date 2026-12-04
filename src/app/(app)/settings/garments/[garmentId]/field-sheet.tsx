'use client'

import { ArchiveIcon, XIcon } from 'lucide-react'
import { useId, useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'
import { ChoiceChip } from '@/components/choice-chip'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fieldErrorsOf, NOT_SAVED_MESSAGE } from '@/lib/action-result'
import type { FieldType } from '@/lib/measurement-values'
import {
  FIELD_TYPE_HINT,
  FIELD_TYPE_LABEL,
  FIELD_TYPES,
  fieldInputSchema,
  MAX_CHOICES,
  SETTINGS_MESSAGES,
} from '@/lib/settings-schema'
import type { SettingsField } from '@/server/settings'
import { addFieldAction, archiveFieldAction, restoreFieldAction, updateFieldAction } from '../../actions'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  garmentId: string
  /** The field to edit, or null to add one. */
  field: SettingsField | null
}

const sameChoice = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Add field / Edit field: the label, the type (Number, Text or Choice) and, for Choice,
 * its options as chips. Editing also offers Archive. Give it a new `key` each time it opens.
 */
export function FieldSheet({ open, onOpenChange, garmentId, field }: Props) {
  const formId = useId()
  const ids = {
    label: `${formId}-label`,
    type: `${formId}-type`,
    typeHint: `${formId}-type-hint`,
    choices: `${formId}-choices`,
    choicesError: `${formId}-choices-error`,
  }
  const [label, setLabel] = useState(field?.label ?? '')
  const [type, setType] = useState<FieldType>(field?.type ?? 'number')
  const [choices, setChoices] = useState<string[]>(field?.choices ?? [])
  const [newChoice, setNewChoice] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, startSave] = useTransition()
  const [archiving, startArchive] = useTransition()
  const busy = saving || archiving
  // Values saved under this field were typed for its type: changing it would hide them.
  const typeLocked = field?.inUse === true

  const clearError = (key: string) =>
    setErrors((current) => {
      if (!(key in current)) return current
      const rest = { ...current }
      delete rest[key]
      return rest
    })

  /** Adds what is typed in "New option" to the options; returns the options as they are then. */
  function addChoice(): string[] {
    const value = newChoice.trim()
    if (!value) return choices
    let problem: string | null = null
    if (choices.some((choice) => sameChoice(choice, value))) problem = SETTINGS_MESSAGES.choiceRepeated
    else if (value.length > 40) problem = SETTINGS_MESSAGES.choiceLong
    else if (choices.length >= MAX_CHOICES) problem = SETTINGS_MESSAGES.tooManyChoices
    if (problem) {
      setErrors((current) => ({ ...current, choices: problem }))
      return choices
    }
    const next = [...choices, value]
    setChoices(next)
    setNewChoice('')
    clearError('choices')
    return next
  }

  function save(event: FormEvent) {
    event.preventDefault()
    // An option typed but not yet added counts: it is plainly meant to be one.
    const options = type === 'choice' ? addChoice() : []
    const parsed = fieldInputSchema.safeParse({ label, type, choices: options })
    if (!parsed.success) {
      setErrors(fieldErrorsOf(parsed.error.issues))
      return
    }
    const input = parsed.data
    startSave(async () => {
      const result = await (field ? updateFieldAction(field.id, input) : addFieldAction(garmentId, input)).catch(() => null)
      if (!result || !result.ok) {
        if (result?.fieldErrors) setErrors(result.fieldErrors)
        else toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      onOpenChange(false)
      toast.success(field ? `${input.label} saved` : `${input.label} added`)
    })
  }

  function archive() {
    if (!field) return
    const target = field
    startArchive(async () => {
      const result = await archiveFieldAction(target.id).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      onOpenChange(false)
      toast.success(`${target.label} archived`, { action: { label: 'Undo', onClick: () => void undoArchive(target) } })
    })
  }

  return (
    <Drawer open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DrawerContent>
        <form onSubmit={save} noValidate className="mx-auto w-full max-w-md overflow-y-auto">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">{field ? 'Edit field' : 'Add field'}</DrawerTitle>
            <DrawerDescription className="text-base">
              {field ? 'Saved measurements keep their values.' : 'It shows last when measuring. Move it with ↑ ↓.'}
            </DrawerDescription>
          </DrawerHeader>

          <div className="grid gap-5 px-4">
            <div className="grid gap-1.5">
              <Label htmlFor={ids.label} className="text-base">
                Label
              </Label>
              <Input
                id={ids.label}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="done"
                maxLength={40}
                placeholder="e.g. Chest"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value)
                  clearError('label')
                }}
                aria-invalid={errors.label ? true : undefined}
                aria-describedby={errors.label ? `${ids.label}-error` : undefined}
                className="text-lg"
              />
              {errors.label && (
                <p id={`${ids.label}-error`} className="text-sm font-medium text-destructive">
                  {errors.label}
                </p>
              )}
            </div>

            <div className="grid gap-2">
              <p id={ids.type} className="text-base font-medium">
                Type
              </p>
              <div role="group" aria-labelledby={ids.type} aria-describedby={ids.typeHint} className="flex flex-wrap gap-2">
                {FIELD_TYPES.map((option) => (
                  <ChoiceChip
                    key={option}
                    pressed={type === option}
                    disabled={typeLocked && option !== type}
                    onClick={() => {
                      setType(option)
                      clearError('type')
                      clearError('choices')
                    }}
                    className="disabled:opacity-40"
                  >
                    {FIELD_TYPE_LABEL[option]}
                  </ChoiceChip>
                ))}
              </div>
              <p id={ids.typeHint} className="text-sm text-muted-foreground">
                {typeLocked ? 'Saved measurements use this field, so its type stays.' : FIELD_TYPE_HINT[type]}
              </p>
              {errors.type && <p className="text-sm font-medium text-destructive">{errors.type}</p>}
            </div>

            {type === 'choice' && (
              <div className="grid gap-2">
                <p id={ids.choices} className="text-base font-medium">
                  Options
                </p>
                {choices.length > 0 && (
                  <ul aria-labelledby={ids.choices} className="flex flex-wrap gap-2">
                    {choices.map((choice) => (
                      <li key={choice} className="flex h-11 max-w-full items-center gap-1 rounded-full border bg-muted/60 pr-1 pl-4">
                        <span className="line-clamp-1 break-all">{choice}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${choice}`}
                          onClick={() => {
                            setChoices((current) => current.filter((entry) => entry !== choice))
                            clearError('choices')
                          }}
                          className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-muted"
                        >
                          <XIcon aria-hidden className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <Input
                    aria-label="New option"
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint="enter"
                    maxLength={40}
                    placeholder={choices.length === 0 ? 'e.g. Chinese' : 'Another option'}
                    value={newChoice}
                    onChange={(event) => {
                      setNewChoice(event.target.value)
                      clearError('choices')
                    }}
                    onKeyDown={(event) => {
                      // Enter adds the option instead of saving the field.
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        addChoice()
                      }
                    }}
                    aria-invalid={errors.choices ? true : undefined}
                    aria-describedby={errors.choices ? ids.choicesError : undefined}
                    className="text-lg"
                  />
                  <Button type="button" variant="outline" aria-label="Add option" onClick={addChoice}>
                    Add
                  </Button>
                </div>
                {errors.choices && (
                  <p id={ids.choicesError} className="text-sm font-medium text-destructive">
                    {errors.choices}
                  </p>
                )}
              </div>
            )}
          </div>

          <DrawerFooter className="pb-safe">
            <SubmitButton size="lg" pending={saving} pendingText="Saving…" disabled={archiving}>
              Save field
            </SubmitButton>
            <DrawerClose asChild>
              <Button type="button" variant="outline" size="lg" disabled={busy}>
                Cancel
              </Button>
            </DrawerClose>
            {field && (
              <SubmitButton
                type="button"
                variant="ghost"
                size="lg"
                pending={archiving}
                pendingText="Archiving…"
                disabled={saving}
                onPress={archive}
                className="text-destructive"
              >
                <ArchiveIcon aria-hidden />
                Archive field
              </SubmitButton>
            )}
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}

/** Undo in the "archived" toast. */
async function undoArchive(field: SettingsField) {
  const result = await restoreFieldAction(field.id).catch(() => null)
  if (result?.ok) toast.success(`${field.label} restored`)
  else toast.error(result?.error ?? NOT_SAVED_MESSAGE)
}
