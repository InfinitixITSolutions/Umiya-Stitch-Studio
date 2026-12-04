'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { GarmentMeasureForm } from '@/components/garment-measure-form'
import { useGoBack } from '@/hooks/use-go-back'
import { useOnHide } from '@/hooks/use-on-hide'
import { fail, NOT_SAVED_MESSAGE, type ActionFailure } from '@/lib/action-result'
import type { FieldDef, StoredValues } from '@/lib/measurement-values'
import { saveMeasurementsAction } from '../../../../../actions'

type Props = {
  accountId: string
  personId: string
  garmentId: string
  fields: FieldDef[]
  initial: StoredValues
  children?: ReactNode
}

/** Saves the form as a new measurement set, then returns to the customer. */
export function MeasureEditor({ accountId, personId, garmentId, fields, initial, children }: Props) {
  const goBack = useGoBack(`/customers/${accountId}?person=${personId}`)
  const [pending, startTransition] = useTransition()
  const [failure, setFailure] = useState<ActionFailure | null>(null)

  // A message from a failed save should not greet the user on their next visit.
  useOnHide(() => setFailure(null))

  return (
    <GarmentMeasureForm
      fields={fields}
      initial={initial}
      pending={pending}
      fieldErrors={failure?.fieldErrors}
      formError={failure && !failure.fieldErrors ? failure.error : null}
      onSubmit={(values) =>
        startTransition(async () => {
          const result = await saveMeasurementsAction(personId, garmentId, values).catch(() => fail(NOT_SAVED_MESSAGE))
          if (!result.ok) {
            setFailure(result)
            return
          }
          setFailure(null)
          toast.success('Measurements saved')
          goBack()
        })
      }
    >
      {children}
    </GarmentMeasureForm>
  )
}
