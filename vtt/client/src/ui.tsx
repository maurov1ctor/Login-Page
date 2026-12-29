import { X } from 'lucide-react'
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'

/** Guarda o texto enquanto a pessoa digita e salva após uma pausa ou ao sair do campo. */
function useDraft(value: string, commit: (v: string) => void) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef(0)
  const latest = useRef({ draft, value, commit })
  latest.current = { draft, value, commit }
  const flush = () => {
    clearTimeout(timer.current)
    const { draft, value, commit } = latest.current
    if (draft !== null && draft !== value) commit(draft)
  }
  useEffect(() => flush, []) // fechar a janela não perde o que foi digitado
  return {
    value: draft ?? value,
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 700)
    },
    onBlur: () => { flush(); setDraft(null) },
  }
}
type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void }
export function TextInput({ value, onCommit, ...p }: InputProps) {
  const d = useDraft(value ?? '', onCommit)
  return <input {...p} {...d} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
type NumProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number; onCommit: (v: number) => void }
export function NumInput({ value, onCommit, min, max, ...p }: NumProps) {
  const d = useDraft(String(value ?? 0), v => {
    const n = Number(v.replace(',', '.'))
    if (v.trim() !== '' && Number.isFinite(n)) onCommit(Math.min(Number(max ?? Infinity), Math.max(Number(min ?? -Infinity), n)))
  })
  return <input inputMode="decimal" {...p} {...d} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
export function TextArea({ value, onCommit, ...p }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void }) {
  return <textarea {...p} {...useDraft(value ?? '', onCommit)} />
}

export function Stepper({ value, onChange, min = 0, max = 20, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Menos ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button type="button" aria-label={`Mais ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </span>
  )
}
export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{children}</label>
}

let top = 20
export function FloatingWindow({ title, onClose, width = 620, index = 0, paper, children }: { title: string; onClose: () => void; width?: number; index?: number; paper?: boolean; children: ReactNode }) {
  const [pos, setPos] = useState(() => ({ x: Math.max(8, Math.min(90 + index * 28, innerWidth - width - 8)), y: 60 + index * 28 }))
  const [z, setZ] = useState(() => ++top)
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  return (
    <section className={`window ${paper ? 'paper' : ''}`} role="dialog" aria-label={title} style={{ left: pos.x, top: pos.y, width, zIndex: z }}
      onPointerDownCapture={() => { if (z !== top) setZ(++top) }} onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <header onPointerDown={e => {
        if ((e.target as Element).closest('button')) return
        drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        if (drag.current) setPos({ x: Math.max(80 - width, Math.min(innerWidth - 80, e.clientX - drag.current.dx)), y: Math.max(0, Math.min(innerHeight - 50, e.clientY - drag.current.dy)) })
      }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <h2>{title}</h2>
        <button className="icon" aria-label={`Fechar ${title}`} onClick={onClose}><X size={18} /></button>
      </header>
      <div className="window-body">{children}</div>
    </section>
  )
}
