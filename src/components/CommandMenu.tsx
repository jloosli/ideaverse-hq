import { useEffect } from 'react'
import { Play, SquareTerminal } from 'lucide-react'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import type { Skill } from '@/data/types'

type Props = {
  open: boolean
  setOpen: (open: boolean) => void
  skills: Skill[]
  onRun: (skill: Skill) => void
}

export function CommandMenu({ open, setOpen, skills, onRun }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen(!open)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  const group = (mode: Skill['mode']) => skills.filter((s) => s.mode === mode)

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Skills" description="Run a skill">
      {/* cmdk's parts read their state from a <Command> root; CommandDialog doesn't render one. */}
      <Command>
        <CommandInput placeholder="Run a skill…" />
        <CommandList>
          <CommandEmpty>No skill matches.</CommandEmpty>
          <CommandGroup heading="Runs in the background">
            {group('background').map((s) => (
              <CommandItem key={s.id} value={`${s.label} ${s.id}`} onSelect={() => { setOpen(false); onRun(s) }}>
                <Play /> {s.label}
                <span className="ml-auto text-xs text-muted-foreground">{s.description}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Opens in the terminal">
            {group('terminal').map((s) => (
              <CommandItem key={s.id} value={`${s.label} ${s.id}`} onSelect={() => { setOpen(false); onRun(s) }}>
                <SquareTerminal /> {s.label}
                <span className="ml-auto text-xs text-muted-foreground">{s.description}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
