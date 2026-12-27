import {Input} from '@/components/ui/input'
"use client"

import * as React from "react"
import { format, parse, isValid } from "date-fns"
import { fr } from "date-fns/locale"
import { CalendarIcon } from "lucide-react"

import { Calendar } from "@/components/ui/calendar"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import "./calendar-popover.css"

// Gabarit shadcn « Date Picker Input » (base), en français.
// Valeur : yyyy-MM-dd, ou yyyy-MM-ddTHH:mm avec `time`. Le champ caché `name` garde la soumission native.
type Props = {
  label?: string
  name?: string
  value?: string
  defaultValue?: string
  required?: boolean
  min?: string
  max?: string
  time?: boolean
  onChange?: (v: string) => void
}

const parseDay = (v?: string) => {
  if (!v) return undefined
  const d = parse(v.slice(0, 10), "yyyy-MM-dd", new Date())
  return isValid(d) ? d : undefined
}
const formatDate = (d?: Date) => (d ? format(d, "PPP", { locale: fr }) : "")

export function DatePicker({ label, name, value, defaultValue = "", required = false, min, max, time = false, onChange }: Props) {
  const id = React.useId()
  const [inner, setInner] = React.useState(defaultValue)
  const [open, setOpen] = React.useState(false)
  const controlled = value !== undefined
  const current = controlled ? value! : inner
  const dayStr = current.slice(0, 10)
  const hm = time ? current.slice(11, 16) || "00:00" : ""
  const date = parseDay(dayStr)
  const minD = parseDay(min)
  const maxD = parseDay(max)

  const [text, setText] = React.useState(formatDate(date))
  const [month, setMonth] = React.useState<Date | undefined>(date)
  React.useEffect(() => {
    setText(formatDate(date))
    if (date) setMonth(date)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayStr])

  const emit = (d: string, t: string) => {
    const next = !d ? "" : time ? `${d}T${t || "00:00"}` : d
    if (!controlled) setInner(next)
    onChange?.(next)
  }

  return (
    <Field className="w-full">
      {label && <FieldLabel htmlFor={id}>{label}{required ? " *" : ""}</FieldLabel>}
      <InputGroup>
        <InputGroupInput
          id={id}
          value={text}
          placeholder="Choisir une date"
          onChange={(e) => {
            const v = e.target.value
            setText(v)
            if (!v) return emit("", hm)
            const parsed = parse(v, "PPP", new Date(), { locale: fr })
            if (isValid(parsed)) {
              setMonth(parsed)
              emit(format(parsed, "yyyy-MM-dd"), hm)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault()
              setOpen(true)
            }
          }}
        />
        <InputGroupAddon align="inline-end">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <InputGroupButton variant="ghost" size="icon-xs" aria-label="Choisir la date">
                  <CalendarIcon />
                  <span className="sr-only">Choisir la date</span>
                </InputGroupButton>
              }
            />
            <PopoverContent className="w-auto overflow-hidden p-0" align="end" alignOffset={-8} sideOffset={10}>
              <Calendar
                mode="single"
                captionLayout="dropdown"
                startMonth={minD ?? new Date(Math.min(1900,date?.getFullYear()??1900),0)}
                endMonth={maxD ?? new Date(Math.max(new Date().getFullYear()+100,date?.getFullYear()??0),11)}
                locale={fr}
                selected={date}
                month={month}
                onMonthChange={setMonth}
                disabled={(d) => !!(minD && d < minD) || !!(maxD && d > maxD)}
                onSelect={(d) => {
                  setOpen(false)
                  emit(d ? format(d, "yyyy-MM-dd") : "", hm)
                }}
              />
            </PopoverContent>
          </Popover>
        </InputGroupAddon>
      </InputGroup>
      {time && (
        <Input type="time" aria-label="Heure" value={hm} disabled={!date} onChange={(e) => emit(dayStr, e.target.value)} />
      )}
      <Input name={name} type="text" value={current} required={required} readOnly tabIndex={-1} aria-hidden style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none", padding: 0, border: 0, minHeight: 0 }} />
    </Field>
  )
}
