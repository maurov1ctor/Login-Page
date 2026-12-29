import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CABO_TOTAL, CONHECIMENTOS, INSTINTOS, NIVEIS_SAUDE, PRATICAS, saude } from '../../../shared/systems/assimilacao.ts'
import { Die } from '../glyphs.tsx'
import { useConn } from '../store.ts'
import { Check, NumInput, Stepper, TextArea, TextInput } from '../ui.tsx'
import type { SheetProps } from './index.ts'

type Pick = { group: 'conhecimentos' | 'praticas'; key: string } | null
const NAMES = { conhecimentos: CONHECIMENTOS, praticas: PRATICAS } as Record<string, Record<string, string>>

function Dots({ label, value, onChange, on, onPick }: { label: string; value: number; onChange: (v: number) => void; on: boolean; onPick: () => void }) {
  return (
    <li className={on ? 'on' : ''}>
      <button className="trait" aria-pressed={on} onClick={onPick}>{label}</button>
      <span className="dots" role="group" aria-label={`${label}: ${value} de 5`}>{[1, 2, 3, 4, 5].map(n => <button key={n} aria-label={`${label} ${n}`} className={n <= value ? 'full' : ''} onClick={() => onChange(value === n ? n - 1 : n)} />)}</span>
    </li>)
}
function Entries({ title, items, add, onChange }: { title: string; items: { nome: string; texto: string }[]; add: string; onChange: (v: { nome: string; texto: string }[]) => void }) {
  const edit = (i: number, p: object) => onChange(items.map((x, n) => (n === i ? { ...x, ...p } : x)))
  return <section><h3>{title}</h3>
    <ul className="entries">{items.map((x, i) => <li key={i}>
      <TextInput aria-label="Nome" placeholder="Nome" value={x.nome} onCommit={nome => edit(i, { nome })} />
      <button className="icon" aria-label={`Tirar ${x.nome || 'item'}`} onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 size={15} /></button>
      <TextArea aria-label="Descrição" placeholder="Efeito" rows={2} value={x.texto} onCommit={texto => edit(i, { texto })} /></li>)}</ul>
    <button onClick={() => onChange([...items, { nome: '', texto: '' }])}><Plus size={15} />{add}</button></section>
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

  return <>
    {infectado && <section className="grid3">
      <label>Evento marcante<TextInput value={d.evento} onCommit={v => set('evento', v)} /></label>
      <label>Ocupação<TextInput value={d.ocupacao} onCommit={v => set('ocupacao', v)} /></label>
      <label>Geração<TextInput value={d.geracao} onCommit={v => set('geracao', v)} /></label>
    </section>}

    <section className="traits">
      <div><h3>Instintos</h3><ul>{Object.entries(INSTINTOS).map(([k, n]) => <Dots key={k} label={n} value={val('instintos', k)} on={inst === k} onPick={() => setInst(inst === k ? null : k)} onChange={v => set(`instintos.${k}`, v)} />)}</ul></div>
      {(['conhecimentos', 'praticas'] as const).map(g => <div key={g}><h3>{g === 'praticas' ? 'Práticas' : 'Conhecimentos'}</h3><ul>{Object.entries(NAMES[g]).map(([k, n]) =>
        <Dots key={k} label={n} value={val(g, k)} on={apt?.key === k} onPick={() => setApt(apt?.key === k ? null : { group: g, key: k })} onChange={v => set(`${g}.${k}`, v)} />)}</ul></div>)}
    </section>

    {edit && <section className="test">
      <div className="test-pool">{pool.length ? pool.flatMap(p => Array.from({ length: p.count }, (_, i) => <Die key={p.die + i} die={p.die} value={Number(p.die.slice(1))} size={34} />)) : <p>Escolha um Instinto e um Conhecimento ou Prática para montar o teste.</p>}</div>
      <div className="row">
        {['d6', 'd10', 'd12'].map(k => <span key={k} className="inline">{k} extra <Stepper label={`${k} extra`} min={k === 'd12' ? 0 : -5} max={10} value={extra[k]} onChange={v => setExtra({ ...extra, [k]: v })} /></span>)}
        <span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={keep} onChange={setKeep} /></span>
        <Check checked={secret} onChange={setSecret}>Secreta</Check>
        <button className="primary" disabled={!pool.length} onClick={() => { conn.op({ op: 'roll', pool, keep, label, secret, penalty: s.penalidade, as: doc.data.name }); setExtra({ d6: 0, d10: 0, d12: 0 }); setKeep(1) }}>Rolar {label || 'dados'}</button>
      </div>
    </section>}

    <div className="cols">
      <section><h3>Saúde: {s.nome}</h3>
        {!!s.penalidade && <p className="warn">Todos os testes perdem {s.penalidade} de Sucesso.{s.nivel <= 2 && ' Agir custa Determinação.'}</p>}
        <ol className="health">{NIVEIS_SAUDE.map((nome, li) => <li key={nome} className={6 - li === s.nivel ? 'on' : ''}><span>{nome}</span>
          <span className="boxes">{Array.from({ length: s.porNivel }, (_, i) => {
            const n = li * s.porNivel + i + 1, hurt = n <= s.max - s.resta
            return <button key={i} aria-label={`${nome}, ponto ${i + 1}${hurt ? ', perdido' : ''}`} className={hurt ? 'hurt' : ''} onClick={() => set('dano', s.max - s.resta === n ? n - 1 : n)} />
          })}</span></li>)}</ol>
      </section>
      {infectado && <section><h3>Cabo de guerra</h3>
        <div className="rope">
          <div className="rope-ends"><b>Determinação {determinacao}</b><b>Assimilação {cabo.assimilacao}</b></div>
          <input type="range" min={0} max={CABO_TOTAL} value={determinacao} aria-label="Nível de Determinação" style={{ '--pos': `${determinacao * 10}%` } as any} onChange={e => set('cabo.assimilacao', CABO_TOTAL - Number(e.target.value))} />
          <div className="rope-ends">
            <label>Pontos<NumInput min={0} max={99} value={cabo.pontosDeterminacao} onCommit={v => set('cabo.pontosDeterminacao', v)} /></label>
            <label>Pontos<NumInput min={0} max={99} value={cabo.pontosAssimilacao} onCommit={v => set('cabo.pontosAssimilacao', v)} /></label>
          </div>
        </div>
        <h3>Propósitos</h3>
        {([['pessoal1', 'Pessoal'], ['pessoal2', 'Pessoal'], ['coletivo', 'Coletivo']] as const).map(([k, n]) => <label key={k}>{n}<TextInput value={d.propositos?.[k] ?? ''} onCommit={v => set(`propositos.${k}`, v)} /></label>)}
      </section>}
    </div>
    <div className="cols">
      <Entries title="Características" add="Característica" items={d.caracteristicas ?? []} onChange={v => set('caracteristicas', v)} />
      <Entries title="Assimilações" add="Assimilação" items={d.assimilacoes ?? []} onChange={v => set('assimilacoes', v)} />
    </div>
    {infectado && <Entries title="Equipamento" add="Item" items={d.inventario ?? []} onChange={v => set('inventario', v)} />}
    <section><h3>Anotações</h3><TextArea aria-label="Anotações" rows={4} value={d.notas ?? ''} onCommit={v => set('notas', v)} /></section>
  </>
}
