import { ChevronDownIcon } from 'lucide-react'
import { RestoreButton } from '@/components/restore-button'
import { describeField } from '@/lib/settings-schema'
import type { SettingsField } from '@/server/settings'
import { restoreFieldAction } from '../../actions'

/** Fields taken out of use, folded away, each with Restore. */
export function ArchivedFields({ fields }: { fields: SettingsField[] }) {
  return (
    <details className="group rounded-xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
        <span className="flex-1">Archived fields</span>
        <span className="text-sm text-muted-foreground tabular-nums">{fields.length}</span>
        <ChevronDownIcon aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <p className="px-4 pb-2 text-sm text-muted-foreground">Not shown when measuring. Saved measurements keep their values.</p>
      <ul className="divide-y border-t">
        {fields.map((field) => (
          <li key={field.id} className="flex items-center gap-2 py-2 pr-2 pl-4">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 font-medium break-all">{field.label}</p>
              <p className="line-clamp-1 text-sm break-all text-muted-foreground">{describeField(field.type, field.choices)}</p>
            </div>
            <RestoreButton name={field.label} onRestore={restoreFieldAction.bind(null, field.id)} />
          </li>
        ))}
      </ul>
    </details>
  )
}
