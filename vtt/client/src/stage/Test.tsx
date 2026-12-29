import { X } from 'lucide-react'
import { useState } from 'react'
import { traitLabel, traitPool } from '../../../shared/systems/index.ts'
import type { Doc, Message, Sheet } from '../../../shared/types.ts'
import { Die, Glyph } from '../glyphs.tsx'
import { rollField } from '../sheets/Generic.tsx'
import { useConn, type TableConn } from '../store.ts'
import { Check, Stepper } from '../ui.tsx'

/** Uma rolagem pronta: traços da ficha, dados avulsos ou um campo da ficha genérica. */
export interface Shot { traits?: string[]; dice?: Record<string, number>; keep?: number; field?: string; secret?: boolean }
const loose = (s: Shot) => Object.entries(s.dice ?? {}).filter(([, n]) => n).map(([die, count]) => ({ die, count }))
export const shotLabel = (conn: TableConn, s: Shot) => s.field ?? [traitLabel(conn.system, s.traits ?? []), ...loose(s).map(p => `${p.count}${p.die}`)].filter(Boolean).join(' + ')
export function shoot(conn: TableConn, sheet: Doc<Sheet> | undefined, s: Shot) {
  if (s.field) {
    const c = sheet?.data.data.campos?.find((c: any) => c.nome === s.field)
    return c ? rollField(conn, sheet!, c) : conn.notify(`A ficha não tem o campo ${s.field}.`)
  }
  const pool = [...(sheet && s.traits ? traitPool(conn.system, sheet.data.data, s.traits) : []), ...loose(s)].filter(p => p.count)
  if (!pool.length) return conn.notify(s.traits?.length && !sheet ? 'Selecione uma peça com ficha.' : 'Nenhum dado para rolar.')
  const label = shotLabel(conn, s), as = sheet?.data.name
  if (!conn.system.symbolDice) return conn.op({ op: 'roll', formula: pool.map(p => `${p.count}${p.die}`).join('+'), secret: s.secret, as })
  const wound = s.traits?.length ? conn.system.penalty?.(sheet!.data.data) : undefined
  conn.op({ op: 'roll', pool, keep: s.keep ?? 1, secret: s.secret, label, penalty: wound?.perde ?? 0, penaltyChoice: wound?.escolha, as })
}

/** Escolha de um traço por coluna. */
export function TraitPicker({ value, onChange, data }: { value: string[]; onChange: (v: string[]) => void; data?: any }) {
  const { system } = useConn()
  const slot = (p: string) => system.traits!.find(t => t.id === p.split('.')[0])!.slot
  return <div className="picker">{system.traits!.map(t => (
    <div key={t.id}><h4>{t.label}</h4>{Object.entries(t.items).map(([k, name]) => {
      const path = `${t.id}.${k}`, on = value.includes(path), n = Number(data?.[t.id]?.[k]) || 0
      return <button type="button" key={k} aria-pressed={on} className={data && !n ? 'zero' : ''} onClick={() => onChange(on ? value.filter(v => v !== path) : [...value.filter(v => slot(v) !== t.slot), path].sort((a, b) => Number(slot(a) !== 'instinto') - Number(slot(b) !== 'instinto')))}>{name}{data && <b>{n}</b>}</button>
    })}</div>))}</div>
}

export function Roller({ sheet, start = {}, title = 'Rolar', note, close, save }: { sheet?: Doc<Sheet>; start?: Shot; title?: string; note?: string; close: () => void; save?: (s: Shot | null) => void }) {
  const conn = useConn()
  const [s, setS] = useState<Shot>(start)
  const sys = conn.system, data = sheet?.data.data
  const traits = sys.traits && data?.[sys.traits[0].id]
  const pool = [...(traits ? traitPool(sys, data, s.traits ?? []) : []), ...loose(s)]
  const add = (d: string, n: number) => setS({ ...s, field: undefined, dice: { ...s.dice, [d]: Math.max(0, Math.min(20, (s.dice?.[d] ?? 0) + n)) } })
  return (
    <form className="roller" aria-label={title} onSubmit={e => { e.preventDefault(); save ? save(s) : shoot(conn, sheet, s); close() }} onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <header><h3>{title}</h3>{note && <span>{note}</span>}<button type="button" className="icon" aria-label="Fechar" onClick={close}><X size={18} /></button></header>
      {traits && <TraitPicker value={s.traits ?? []} onChange={traits => setS({ ...s, traits })} data={data} />}
      {!sys.traits && data?.campos?.length > 0 && <div className="pills">{data!.campos.map((c: any, i: number) => <button type="button" key={i} aria-pressed={s.field === c.nome} onClick={() => setS(s.field === c.nome ? {} : { field: c.nome })}>{c.nome}</button>)}</div>}
      <div className="row loose">{sys.quickDice.map(d => <button type="button" key={d} aria-label={`Mais um ${d}`} title="Botão direito remove" onClick={() => add(d, 1)} onContextMenu={e => { e.preventDefault(); add(d, -1) }}><Die die={d} value={Number(d.slice(1))} size={34} />{!!s.dice?.[d] && <b>{s.dice[d]}</b>}</button>)}
        {sys.symbolDice && <span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={s.keep ?? 1} onChange={keep => setS({ ...s, keep })} /></span>}
        {conn.gm && <Check checked={!!s.secret} onChange={secret => setS({ ...s, secret })}>Secreta</Check>}</div>
      <footer><span className="sum">{s.field ?? pool.map(p => `${p.count}${p.die}`).join(' + ')}</span>
        {save && start !== undefined && Object.keys(start).length > 0 && <button type="button" onClick={() => { save(null); close() }}>Esvaziar</button>}
        {(pool.length > 0 || s.traits?.length) && !save ? <button type="button" onClick={() => setS({})}>Limpar</button> : null}
        <button className="primary" disabled={!s.field && !pool.length && !(save && s.traits?.length)}>{save ? 'Salvar atalho' : 'Rolar'}</button></footer>
    </form>)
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
        ? <span key={i} className={`tumble ${d.dropped ? 'dropped' : ''}`} style={{ animationDelay: `${i * 45}ms` }}><Die die={d.die} value={d.value} size={64} /></span>
        : <button key={i} disabled={!mine} aria-pressed={kept.includes(i)} aria-label={`Dado ${i + 1}: ${[...(d.face ?? '')].map(k => symbols.find(s => s.key === k)?.name).join(', ') || 'vazio'}`} style={{ animationDelay: `${i * 45}ms` }}
          className={`tumble ${kept.includes(i) ? 'kept' : kept.length ? 'dropped' : ''}`} onClick={() => pick(i)}><Die die={d.die} face={d.face} symbols={symbols} size={r.dice.length > 7 ? 54 : 72} /></button>)}</div>
      {r.mode === 'numeric' ? <output className="big-total">{r.total}</output>
        : kept.length ? <div className="big-symbols">{symbols.map(s => {
          const n = Math.max(0, kept.reduce((t, i) => t + [...(r.dice[i].face ?? '')].filter(k => k === s.key).length, 0) - (s.key === 'S' && !r.penaltyChoice ? r.penalty ?? 0 : 0))
          return <span key={s.key} className={n ? '' : 'zero'}><Glyph k={s.key} color={s.color} size={24} /><b>{n}</b>{s.name}</span>
        })}</div>
          : <p>{mine ? `Escolha ${r.keep === 1 ? '1 dado' : `até ${r.keep} dados`}` : 'Escolhendo…'}</p>}
      {!!r.penalty && kept.length > 0 && <p className="hint">Ferimentos: −{r.penalty} Sucesso{r.penaltyChoice && ' ou Adaptação, à escolha'}</p>}
    </section>)
}
