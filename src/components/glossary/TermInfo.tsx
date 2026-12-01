// The (i) icon placed next to a technical term. Tapping it opens a bottom sheet
// with a short explanation and a "Don't show this again" option. Once that is
// checked, the sheet no longer opens for this term; the (i) still works and
// shows the one-line summary in a small popover instead.

import { useState } from 'react'
import { Info } from 'lucide-react'

import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { GLOSSARY, isTermDismissed, setTermDismissed, type GlossaryTermId } from '@/lib/glossary'
import { cn } from '@/lib/utils'

interface TermInfoProps {
  term: GlossaryTermId
  /** Reported on every open/close so a live workout can pause its timer. */
  onOpenChange?: (open: boolean) => void
  className?: string
}

export function TermInfo({ term, onOpenChange, className }: TermInfoProps) {
  const entry = GLOSSARY[term]
  const [sheetOpen, setSheetOpen] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const [dismissed, setDismissed] = useState(() => isTermDismissed(term))
  const checkboxId = `glossary-dont-show-${term}`

  const changeSheet = (open: boolean) => {
    setSheetOpen(open)
    onOpenChange?.(open)
  }

  const changeHint = (open: boolean) => {
    setHintOpen(open)
    onOpenChange?.(open)
  }

  const iconClass = cn(
    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    className,
  )
  const icon = <Info className="h-3.5 w-3.5" aria-hidden="true" />
  const label = `About ${entry.title}`

  return (
    <>
      {dismissed ? (
        <Popover open={hintOpen} onOpenChange={changeHint}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={label} className={iconClass}>
              {icon}
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" className="max-w-xs border-[#1E2633] bg-[#131820] text-white">
            <p className="text-sm font-semibold">{entry.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-white/70">{entry.summary}</p>
          </PopoverContent>
        </Popover>
      ) : (
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          onClick={() => changeSheet(true)}
          className={iconClass}
        >
          {icon}
        </button>
      )}

      <Sheet open={sheetOpen} onOpenChange={changeSheet}>
        <SheetContent
          side="bottom"
          className="rounded-t-3xl border-[#1E2633] bg-[#131820] px-5 pb-8 pt-3 text-white"
        >
          <SheetHeader className="p-0 text-left">
            <SheetTitle className="text-lg font-semibold text-white">{entry.title}</SheetTitle>
            <SheetDescription className="text-sm text-white/60">{entry.summary}</SheetDescription>
          </SheetHeader>

          <div className="mt-4 space-y-2 text-sm leading-relaxed text-white/75">
            {entry.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Checkbox
              id={checkboxId}
              checked={dismissed}
              onCheckedChange={(checked) => {
                const next = checked === true
                setDismissed(next)
                setTermDismissed(term, next)
              }}
              className="border-[#1E2633] data-[state=checked]:bg-[#00D1B2] data-[state=checked]:text-[#090C10]"
            />
            <Label htmlFor={checkboxId} className="text-sm font-medium text-white/80">
              Don&apos;t show this again
            </Label>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
