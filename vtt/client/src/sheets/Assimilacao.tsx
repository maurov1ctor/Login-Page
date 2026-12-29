import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CABO_TOTAL, CONHECIMENTOS, INSTINTOS, NIVEIS_SAUDE, PRATICAS, saude } from '../../../shared/systems/assimilacao.ts'
import { Die } from '../glyphs.tsx'
import { useConn } from '../store.ts'
import { Check, Stepper, TextArea, TextInput } from '../ui.tsx'
import type { SheetProps } from './index.ts'
import { Overgrowth } from './Overgrowth.tsx'
import { Access, NameField, Portrait } from './parts.tsx'

const TABS = { tracos: 'Traços', poderes: 'Assimilações', equipamento: 'Equipamento', historia: 'História' }
type Pick = { group: 'conhecimentos' | 'praticas'; key: string } | null
const NAMES = { conhecimentos: CONHECIMENTOS, praticas: PRATICAS } as Record<string, Record<string, string>>

function Dots({ label, value, onChange, on, onPick }: { label: string; value: number; onChange: (v: number) => void; on: boolean; onPick: () => void }) {
  return (
    <li className={`${on ? 'on' : ''} ${value ? '' : 'nil'}`}>
      <button className="trait" aria-pressed={on} onClick={onPick}>{label}</button>
      <span className="dots" role="group" aria-label={`${label}: ${value} de 5`}>{[1, 2, 3, 4, 5].map(n => <button key={n} aria-label={`${label} ${n}`} className={n <= value ? 'full' : ''} onClick={() => onChange(value === n ? n - 1 : n)} />)}</span>
    </li>)
}
function Entries({ title, items, add, onChange }: { title: string; items: { nome: string; texto: string }[]; add: string; onChange: (v: { nome: string; texto: string }[]) => void }) {
  const edit = (i: number, p: object) => onChange(items.map((x, n) => (n === i ? { ...x, ...p } : x)))
  return <section><header><h3>{title}</h3><button onClick={() => onChange([...items, { nome: '', texto: '' }])}><Plus size={15} />{add}</button></header>
    {!items.length && <p className="empty">Nada anotado.</p>}
    <ul className="entries">{items.map((x, i) => <li key={i}>
      <TextInput aria-label="Nome" placeholder="Nome" value={x.nome} onCommit={nome => edit(i, { nome })} />
      <button className="icon" aria-label={`Tirar ${x.nome || 'item'}`} onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 size={15} /></button>
      <TextArea aria-label="Descrição" placeholder="Efeito" rows={2} value={x.texto} onCommit={texto => edit(i, { texto })} /></li>)}</ul></section>
}

export function AssimilacaoSheet({ doc, edit, set }: SheetProps) {
  const conn = useConn()
  const d = doc.data.data
  const infectado = doc.data.type === 'infectado'
  const [inst, setInst] = useState<string | null>(null)
  const [apt, setApt] = useState<Pick>(null)
  const [extra, setExtra] = useState<Record<string, number>>({ d6: 0, d10: 0, d12: 0 })
  const [keep, setKeep] = useState(1)
  const [secret, setSecret] = useState(!infectado)
  const s = saude(d)
  const val = (g: string, k: string) => Number(d[g]?.[k]) || 0
  const pool = [
    { die: 'd6', count: Math.max(0, (inst ? val('instintos', inst) : 0) + extra.d6) },
    { die: 'd10', count: Math.max(0, (apt ? val(apt.group, apt.key) : 0) + extra.d10) },
    { die: 'd12', count: extra.d12 },
  ].filter(p => p.count)
  const label = [inst && (INSTINTOS as any)[inst], apt && NAMES[apt.group][apt.key]].filter(Boolean).join(' + ')
  const cabo = { assimilacao: 1, pontosDeterminacao: 9, pontosAssimilacao: 1, ...d.cabo }
  const determinacao = CABO_TOTAL - cabo.assimilacao
  const [tab, setTab] = useState<keyof typeof TABS>('tracos')
  const roll = () => { conn.op({ op: 'roll', pool, keep, label, secret, penalty: s.penalidade, as: doc.data.name }); setExtra({ d6: 0, d10: 0, d12: 0 }); setKeep(1) }

  return <div className="asm">
    <fieldset disabled={!edit} className="asm-side">
      <Portrait doc={doc} edit={edit}>{infectado && <Overgrowth seed={doc.id} level={cabo.assimilacao} />}</Portrait>
      <section className="vital">
        <header><h3>Saúde</h3><span>{s.nome}</span><span className="stepper"><button aria-label="Sofrer 1 de dano" disabled={!s.resta} onClick={() => set('dano', s.max - s.resta + 1)}>−</button><output>{s.resta}/{s.max}</output><button aria-label="Curar 1" disabled={s.resta === s.max} onClick={() => set('dano', s.max - s.resta - 1)}>+</button></span></header>
        <ol className="health">{NIVEIS_SAUDE.map((nome, li) => <li key={nome} className={6 - li === s.nivel ? 'on' : 6 - li > s.nivel ? 'gone' : ''}><span>{nome}</span>
          <span className="boxes">{Array.from({ length: s.porNivel }, (_, i) => {
            const n = li * s.porNivel + i + 1, hurt = n <= s.max - s.resta
            return <button key={i} aria-label={`${nome}, ponto ${i + 1}${hurt ? ', perdido' : ''}`} className={hurt ? 'hurt' : ''} onClick={() => set('dano', s.max - s.resta === n ? n - 1 : n)} />
          })}</span></li>)}</ol>
        {!!s.penalidade && <p className="warn">−{s.penalidade} Sucesso em todos os testes{s.nivel <= 2 && '. Agir custa Determinação'}</p>}
      </section>
      {infectado && <section className="tug">
        <div className="tug-ends">
          <div className="det"><b>{determinacao}</b><h3>Determinação</h3></div>
          <div className="ass"><b>{cabo.assimilacao}</b><h3>Assimilação</h3></div>
        </div>
        <div className="tug-rope" role="group" aria-label={`Cabo de guerra: Determinação ${determinacao}, Assimilação ${cabo.assimilacao}`}>{Array.from({ length: CABO_TOTAL }, (_, i) => <button key={i} className={i < determinacao ? 'det' : 'ass'} aria-label={`Determinação ${i + 1}`} onClick={() => set('cabo.assimilacao', CABO_TOTAL - (determinacao === i + 1 ? i : i + 1))} />)}</div>
        <div className="tug-ends points">
          <div><small>Pontos</small><Stepper label="pontos de Determinação" max={99} value={cabo.pontosDeterminacao} onChange={v => set('cabo.pontosDeterminacao', v)} /></div>
          <div><small>Pontos</small><Stepper label="pontos de Assimilação" max={99} value={cabo.pontosAssimilacao} onChange={v => set('cabo.pontosAssimilacao', v)} /></div>
        </div>
      </section>}
    </fieldset>

    <div className="asm-main">
      <fieldset disabled={!edit} className="asm-head">
        <NameField doc={doc} edit={edit} />
        {infectado && <div className="grid2">
          <label>Ocupação<TextInput value={d.ocupacao ?? ''} onCommit={v => set('ocupacao', v)} /></label>
          <label>Geração<TextInput value={d.geracao ?? ''} onCommit={v => set('geracao', v)} /></label></div>}
        <Access doc={doc} edit={edit} />
      </fieldset>
      <div className="tabs" role="tablist">{Object.entries(TABS).filter(([k]) => infectado || k !== 'equipamento').map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k as any)}>{k === 'historia' && !infectado ? 'Anotações' : n}</button>)}</div>
      <fieldset disabled={!edit} className="asm-body" role="tabpanel">
        {tab === 'tracos' && <section className="traits">
          <div className="d6"><h3><Die die="d6" value={6} size={22} />Instintos</h3><ul>{Object.entries(INSTINTOS).map(([k, n]) => <Dots key={k} label={n} value={val('instintos', k)} on={inst === k} onPick={() => setInst(inst === k ? null : k)} onChange={v => set(`instintos.${k}`, v)} />)}</ul></div>
          {(['conhecimentos', 'praticas'] as const).map(g => <div key={g} className="d10"><h3><Die die="d10" value={10} size={22} />{g === 'praticas' ? 'Práticas' : 'Conhecimentos'}</h3><ul>{Object.entries(NAMES[g]).map(([k, n]) =>
            <Dots key={k} label={n} value={val(g, k)} on={apt?.key === k} onPick={() => setApt(apt?.key === k ? null : { group: g, key: k })} onChange={v => set(`${g}.${k}`, v)} />)}</ul></div>)}
        </section>}
        {tab === 'poderes' && <>
          <Entries title="Assimilações" add="Assimilação" items={d.assimilacoes ?? []} onChange={v => set('assimilacoes', v)} />
          <Entries title="Características" add="Característica" items={d.caracteristicas ?? []} onChange={v => set('caracteristicas', v)} /></>}
        {tab === 'equipamento' && <Entries title="Equipamento" add="Item" items={d.inventario ?? []} onChange={v => set('inventario', v)} />}
        {tab === 'historia' && <>
          {infectado && <>
            <label>Evento marcante<TextArea rows={2} value={d.evento ?? ''} onCommit={v => set('evento', v)} /></label>
            {([['pessoal1', 'Propósito pessoal'], ['pessoal2', 'Segundo propósito pessoal'], ['coletivo', 'Propósito coletivo']] as const).map(([k, n]) => <label key={k}>{n}<TextInput value={d.propositos?.[k] ?? ''} onCommit={v => set(`propositos.${k}`, v)} /></label>)}</>}
          <label>Anotações<TextArea rows={7} value={d.notas ?? ''} onCommit={v => set('notas', v)} /></label></>}
      </fieldset>
      {edit && tab === 'tracos' && <section className="test">
        <div className="test-pool"><div>{pool.flatMap(p => Array.from({ length: p.count }, (_, i) => <Die key={p.die + i} die={p.die} value={Number(p.die.slice(1))} size={30} />))}</div>
          <Check checked={secret} onChange={setSecret}>Secreta</Check>
          <button className="primary" disabled={!pool.length} onClick={roll}>Rolar {label}</button></div>
        <div className="row">
          {['d6', 'd10', 'd12'].map(k => <span key={k} className="inline">{k} <Stepper label={`${k} extra`} min={k === 'd12' ? 0 : -5} max={10} value={extra[k]} onChange={v => setExtra({ ...extra, [k]: v })} /></span>)}
          <span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={keep} onChange={setKeep} /></span>
        </div>
      </section>}
    </div>
  </div>
}
