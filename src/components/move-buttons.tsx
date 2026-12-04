import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = {
  /** What moves, for the buttons' names: "Move Shirt up". */
  name: string
  index: number
  count: number
  onMove: (delta: -1 | 1) => void
}

/** ↑ and ↓ at the end of a row, for putting a list in order without dragging. */
export function MoveButtons({ name, index, count, onMove }: Props) {
  return (
    <div className="flex shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${name} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
        className="text-muted-foreground"
      >
        <ArrowUpIcon aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${name} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
        className="text-muted-foreground"
      >
        <ArrowDownIcon aria-hidden />
      </Button>
    </div>
  )
}
