import { X } from 'lucide-react'
import { useState } from 'react'
import { traitLabel, traitPool } from '../../../shared/systems/index.ts'
import type { Doc, Message, Sheet } from '../../../shared/types.ts'
import { Die, Glyph } from '../glyphs.tsx'
import { rollField } from '../sheets/Generic.tsx'
import { useConn, type TableConn } from '../store.ts'
import { Stepper } from '../ui.tsx'

export function rollTraits(conn: TableConn, sheet: Doc<Sheet>, traits: string[], o: { d12?: number; keep?: number; secret?: boolean } = {}) {
  const pool = [...traitPool(conn.system, sheet.data.data, traits), { die: 'd12', count: o.d12 ?? 0 }].filter(p => p.count)
  if (!pool.length) return conn.notify('Esses traços estão em zero. Escolha outros ou some um d12.')
  conn.op({ op: 'roll', pool, keep: o.keep ?? 1, secret: o.secret, label: traitLabel(conn.system, traits), penalty: conn.system.penalty?.(sheet.data.data) ?? 0, as: sheet.data.name })
}

/** Escolha de um traço por coluna. Serve ao jogador que rola e ao mestre que pede um teste. */
export function TraitPicker({ value, onChange, data }: { value: string[]; onChange: (v: string[]) => void; data?: any }) {
  const { system } = useConn()
  const slot = (p: string) => system.traits!.find(t => t.id === p.split('.')[0])!.slot
  return <div className="picker">{system.traits!.map(t => (
    <div key={t.id}><h4>{t.label}</h4>{Object.entries(t.items).map(([k, name]) => {
      const path = `${t.id}.${k}`, on = value.includes(path), n = Number(data?.[t.id]?.[k]) || 0
      return <button type="button" key={k} aria-pressed={on} className={data && !n ? 'zero' : ''} onClick={() => onChange(on ? value.filter(v => v !== path) : [...value.filter(v => slot(v) !== t.slot), path].sort((a, b) => Number(slot(a) !== 'instinto') - Number(slot(b) !== 'instinto')))}>{name}{data && <b>{n}</b>}</button>
    })}</div>))}</div>
}

export function QuickTest({ sheet, close, preset }: { sheet: Doc<Sheet>; close: () => void; preset?: { traits: string[]; note: string; label: string } }) {
  const conn = useConn()
  const [traits, setTraits] = useState<string[]>(preset?.traits ?? [])
  const [d12, setD12] = useState(0)
  const [more, setMore] = useState(false)
  const [keep, setKeep] = useState(1)
  const pool = traitPool(conn.system, sheet.data.data, traits)
  if (!conn.system.traits) return (
    <section className="sheetlet" aria-label="Rolar"><header><h3>{preset?.label ?? 'O que você quer rolar?'}</h3><button className="icon" aria-label="Fechar" onClick={close}><X size={18} /></button></header>
      <div className="fields">{(sheet.data.data.campos ?? []).map((c: any, i: number) => <button key={i} onClick={() => { rollField(conn, sheet, c); close() }}>{c.nome}</button>)}</div></section>)
  return (
    <section className="sheetlet" aria-label="Rolar um teste">
      <header><h3>{preset ? `O mestre pediu: ${preset.label}` : 'Como você vai tentar?'}</h3><button className="icon" aria-label="Fechar" onClick={close}><X size={18} /></button></header>
      {preset?.note && <p>{preset.note}</p>}
      {(!preset || more) && <TraitPicker value={traits} onChange={setTraits} data={sheet.data.data} />}
      {more && <div className="row"><span className="inline">d12 assimilado <Stepper label="d12" max={10} value={d12} onChange={setD12} /></span><span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={keep} onChange={setKeep} /></span></div>}
      <footer>
        <div className="test-pool">{[...pool, { die: 'd12', count: d12 }].flatMap(p => Array.from({ length: p.count }, (_, i) => <Die key={p.die + i} die={p.die} value={Number(p.die.slice(1))} size={32} />))}</div>
        <button type="button" className="link" onClick={() => setMore(!more)}>{more ? 'Menos opções' : preset ? 'Mudar' : 'Mais opções'}</button>
        <button className="primary big" disabled={!traits.length && !d12} onClick={() => { rollTraits(conn, sheet, traits, { d12, keep }); close() }}>Rolar</button>
      </footer>
    </section>)
}

/** O resultado no centro da tela, para todos. */
export function RollStage({ m, close }: { m: Message; close: () => void }) {
  const conn = useConn()
  const r = m.roll!, mine = m.uid === conn.me.id
  const symbols = conn.system.symbolDice?.symbols ?? []
  const kept = r.kept ?? []
  const pick = (i: number) => conn.op({ op: 'keep', id: m.id, kept: kept.includes(i) ? kept.filter(k => k !== i) : [...kept, i] })
  return (
    <section className="roll-stage" aria-live="polite">
      <header><b>{m.author}</b><span>{r.label || r.formula}</span><button className="icon" aria-label="Fechar resultado" onClick={close}><X size={18} /></button></header>
      <div className="big-dice">{r.dice.map((d, i) => r.mode === 'numeric'
        ? <span key={i} className={`tumble ${d.dropped ? 'dropped' : ''}`} style={{ animationDelay: `${i * 45}ms` }}><Die die={d.die} value={d.value} size={78} /></span>
        : <button key={i} disabled={!mine} aria-pressed={kept.includes(i)} aria-label={`Dado ${i + 1}: ${[...(d.face ?? '')].map(k => symbols.find(s => s.key === k)?.name).join(', ') || 'vazio'}`} style={{ animationDelay: `${i * 45}ms` }}
          className={`tumble ${kept.includes(i) ? 'kept' : kept.length ? 'dropped' : ''}`} onClick={() => pick(i)}><Die die={d.die} face={d.face} symbols={symbols} size={r.dice.length > 7 ? 62 : 88} /></button>)}</div>
      {r.mode === 'numeric' ? <output className="big-total">{r.total}</output>
        : kept.length ? <div className="big-symbols">{symbols.map(s => {
          const n = Math.max(0, kept.reduce((t, i) => t + [...(r.dice[i].face ?? '')].filter(k => k === s.key).length, 0) - (s.key === 'S' ? r.penalty ?? 0 : 0))
          return <span key={s.key} className={n ? '' : 'zero'}><Glyph k={s.key} color={s.color} size={30} /><b>{n}</b>{s.name}</span>
        })}</div>
          : <p>{mine ? `Toque ${r.keep === 1 ? 'no dado' : `em até ${r.keep} dados`} que você quer manter` : `${m.author} está escolhendo…`}</p>}
      {!!r.penalty && kept.length > 0 && <p className="hint">Ferimentos já descontados: {r.penalty} de Sucesso.</p>}
    </section>)
}
