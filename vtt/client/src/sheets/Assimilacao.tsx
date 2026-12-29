import { Plus, Skull, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CABO_TOTAL, CONHECIMENTOS, INSTINTOS, NIVEIS_SAUDE, PRATICAS, saude } from '../../../shared/systems/assimilacao.ts'
import { Die, Glyph } from '../glyphs.tsx'
import { useConn } from '../store.ts'
import { Check, Stepper, TextArea, TextInput } from '../ui.tsx'
import { Branches } from './Branches.tsx'
import type { SheetProps } from './index.ts'
import { Access, NameField, Portrait } from './parts.tsx'

const TABS = { ficha: 'Ficha', assimilacoes: 'Assimilações', notas: 'Anotações' }
const GROUPS = [['instintos', 'Instintos', INSTINTOS], ['conhecimentos', 'Conhecimentos', CONHECIMENTOS], ['praticas', 'Práticas', PRATICAS]] as const
type Apt = { group: 'conhecimentos' | 'praticas'; key: string } | null
type Entry = { nome: string; texto: string }

function Entries({ title, items, add, onChange }: { title: string; items: Entry[]; add: string; onChange: (v: Entry[]) => void }) {
  const edit = (i: number, p: object) => onChange(items.map((x, n) => (n === i ? { ...x, ...p } : x)))
  return <section><header><h3>{title}</h3><button aria-label={`Incluir ${add}`} className="icon" onClick={() => onChange([...items, { nome: '', texto: '' }])}><Plus size={17} /></button></header>
    <ul className="entries">{items.map((x, i) => <li key={i}>
      <TextInput aria-label="Nome" placeholder="Nome" value={x.nome} onCommit={nome => edit(i, { nome })} />
      <button className="icon" aria-label={`Tirar ${x.nome || 'item'}`} onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 size={15} /></button>
      <TextArea aria-label="Descrição" placeholder="Efeito" rows={1} value={x.texto} onCommit={texto => edit(i, { texto })} /></li>)}</ul></section>
}
const Tri = ({ up }: { up?: boolean }) => <svg viewBox="0 0 20 18" aria-hidden><path d={up ? 'M10 2 18 16H2z' : 'M10 16 18 2H2z'} /></svg>

/** O que cada nível de saúde faz, em símbolos. */
function Effect({ nivel }: { nivel: number }) {
  const n = NIVEIS_SAUDE[5 - nivel]
  if (!n.perde) return <>{n.nome}</>
  return <span className="effect" role="img" aria-label={`Menos ${n.perde} Sucesso${n.escolha ? ' ou Adaptação' : ''}`}>−{n.perde}<Glyph k="S" size={17} />{n.escolha && <>ou<Glyph k="A" size={17} /></>}</span>
}

export function AssimilacaoSheet({ doc, edit, set }: SheetProps) {
  const conn = useConn()
  const d = doc.data.data
  const infectado = doc.data.type === 'infectado'
  const [tab, setTab] = useState<keyof typeof TABS>('ficha')
  const [inst, setInst] = useState<string | null>(null)
  const [apt, setApt] = useState<Apt>(null)
  const [extra, setExtra] = useState<Record<string, number>>({ d6: 0, d10: 0, d12: 0 })
  const [keep, setKeep] = useState(1)
  const [secret, setSecret] = useState(!infectado)
  const s = saude(d), dano = s.max - s.resta
  const val = (g: string, k: string) => Number(d[g]?.[k]) || 0
  const pool = [
    { die: 'd6', count: Math.max(0, (inst ? val('instintos', inst) : 0) + extra.d6) },
    { die: 'd10', count: Math.max(0, (apt ? val(apt.group, apt.key) : 0) + extra.d10) },
    { die: 'd12', count: extra.d12 },
  ].filter(p => p.count)
  const label = [inst && (INSTINTOS as any)[inst], apt && ({ conhecimentos: CONHECIMENTOS, praticas: PRATICAS } as any)[apt.group][apt.key]].filter(Boolean).join(' + ')
  const cabo = { assimilacao: 1, pontosDeterminacao: 9, pontosAssimilacao: 1, ...d.cabo }
  const det = CABO_TOTAL - cabo.assimilacao
  const roll = () => { conn.op({ op: 'roll', pool, keep, label, secret, penalty: s.penalidade, penaltyChoice: s.escolha, as: doc.data.name }); setExtra({ d6: 0, d10: 0, d12: 0 }); setKeep(1) }
  const chosen = (g: string, k: string) => (g === 'instintos' ? inst === k : apt?.group === g && apt.key === k)
  const choose = (g: string, k: string) => (g === 'instintos' ? setInst(inst === k ? null : k) : setApt(chosen(g, k) ? null : { group: g as any, key: k }))
  const ten = Array.from({ length: CABO_TOTAL }, (_, i) => i)
  const field = (k: string, name: string, value: string) => <div className="line">
    <TextInput className="ring" aria-label={`${name}: valor`} maxLength={3} value={d.valores?.[k] ?? ''} onCommit={v => set(`valores.${k}`, v)} />
    <label>{name}<TextInput value={value} onCommit={v => set(k, v)} /></label></div>

  return <div className="asm">
    {/* Borda irregular de tinta */}
    <svg className="defs" aria-hidden><filter id="tinta"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale="3.2" xChannelSelector="R" yChannelSelector="G" /></filter></svg>
    <Branches seed={doc.id} level={infectado ? cabo.assimilacao : 5} />
    <fieldset disabled={!edit} className="asm-head">
      <Portrait doc={doc} edit={edit} />
      <div>
        <NameField doc={doc} edit={edit} />
        {infectado && <>
          {field('geracao', 'Geração', d.geracao ?? '')}
          {field('evento', 'Evento marcante', d.evento ?? '')}
          {field('posicao', 'Posição social', d.posicao ?? d.ocupacao ?? '')}</>}
        <Access doc={doc} edit={edit} />
      </div>
    </fieldset>
    <div className="tabs" role="tablist">{Object.entries(TABS).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k as any)}>{n}</button>)}</div>
    <fieldset disabled={!edit} className={`asm-body ${tab}`} role="tabpanel">
      {tab === 'ficha' && <>
        <div className="asm-col">{GROUPS.map(([g, title, items]) => <section key={g}><h3>{title}</h3>
          <ul className="squares">{Object.entries(items).map(([k, name]) => { const v = val(g, k); return (
            <li key={k} className={`${chosen(g, k) ? 'on' : ''} ${v ? '' : 'nil'}`}>
              <div className="num"><button aria-label={`Menos ${name}`} disabled={v <= 0} onClick={() => set(`${g}.${k}`, v - 1)}>−</button><output aria-label={name}>{v}</output><button aria-label={`Mais ${name}`} disabled={v >= 5} onClick={() => set(`${g}.${k}`, v + 1)}>+</button></div>
              <button className="band" aria-pressed={chosen(g, k)} onClick={() => choose(g, k)}>{name}</button></li>) })}</ul></section>)}
          {infectado && <section className="purposes"><h3>Propósitos</h3><div>
          {([['Individuais', 'pessoal1', 'pessoal2'], ['Relacionais', 'coletivo', 'coletivo2']] as const).map(([n, ...keys]) => <div key={n}><h4>{n}</h4>{keys.map((k, i) => <TextInput key={k} aria-label={`${n} ${i + 1}`} value={d.propositos?.[k] ?? ''} onCommit={v => set(`propositos.${k}`, v)} />)}</div>)}</div></section>}
        </div>
        <div className="asm-col">
          {infectado && <section className="tug">
            <div className="tug-row"><h3>Determinação</h3><span className="level"><button aria-label="Menos Determinação" disabled={det <= 0} onClick={() => set('cabo.assimilacao', cabo.assimilacao + 1)}>−</button><output className="ring">{det}</output><button aria-label="Mais Determinação" disabled={det >= CABO_TOTAL} onClick={() => set('cabo.assimilacao', cabo.assimilacao - 1)}>+</button></span></div>
            <div className="tris det" role="group" aria-label={`Pontos de Determinação: ${cabo.pontosDeterminacao}`}>{ten.map(i => { const n = i + 1, p = cabo.pontosDeterminacao; return <button key={i} className={`${n <= p ? 'full' : ''} ${n <= det ? '' : 'out'}`} aria-label={`Determinação, ponto ${n}`} aria-pressed={n <= p} onClick={() => set('cabo.pontosDeterminacao', p === n ? n - 1 : n)}><Tri up /></button> })}</div>
            <div className="tris ass" role="group" aria-label={`Pontos de Assimilação: ${cabo.pontosAssimilacao}`}>{ten.map(i => { const n = CABO_TOTAL - i, p = cabo.pontosAssimilacao; return <button key={i} className={`${n <= p ? 'full' : ''} ${n <= cabo.assimilacao ? '' : 'out'}`} aria-label={`Assimilação, ponto ${n}`} aria-pressed={n <= p} onClick={() => set('cabo.pontosAssimilacao', p === n ? n - 1 : n)}><Tri /></button> })}</div>
            <div className="tug-row end"><h3>Assimilação</h3><span className="level"><button aria-label="Menos Assimilação" disabled={cabo.assimilacao <= 0} onClick={() => set('cabo.assimilacao', cabo.assimilacao - 1)}>−</button><output className="ring">{cabo.assimilacao}</output><button aria-label="Mais Assimilação" disabled={cabo.assimilacao >= CABO_TOTAL} onClick={() => set('cabo.assimilacao', cabo.assimilacao + 1)}>+</button></span></div>
          </section>}
          <section><h3>Saúde</h3>
            <span className="stepper vital"><button aria-label="Sofrer 1 de dano" disabled={!s.resta} onClick={() => set('dano', dano + 1)}>−</button><output>{s.resta}/{s.max}</output><button aria-label="Curar 1" disabled={!dano} onClick={() => set('dano', dano - 1)}>+</button></span>
            <ol className="health">{[5, 4, 3, 2, 1, 0].map(n => <li key={n} className={n === s.nivel ? 'on' : n > s.nivel ? 'gone' : ''} aria-current={n === s.nivel || undefined}>
              <b className="ring">{n}</b><div className="band"><Effect nivel={n} /></div>
              <div className="boxes">{n === 0 ? <Skull size={20} aria-hidden /> : Array.from({ length: s.porNivel }, (_, i) => {
                const p = (5 - n) * s.porNivel + i + 1, hurt = p <= dano
                return <button key={i} aria-label={`Nível ${n}, ponto ${i + 1}${hurt ? ', perdido' : ''}`} className={hurt ? 'hurt' : ''} onClick={() => set('dano', dano === p ? p - 1 : p)} />
              })}</div></li>)}</ol></section>
          <Entries title="Características" add="característica" items={d.caracteristicas ?? []} onChange={v => set('caracteristicas', v)} />
          {infectado && <Entries title="Equipamentos" add="equipamento" items={d.inventario ?? []} onChange={v => set('inventario', v)} />}
        </div></>}
      {tab === 'assimilacoes' && <Entries title="Assimilações" add="assimilação" items={d.assimilacoes ?? []} onChange={v => set('assimilacoes', v)} />}
      {tab === 'notas' && <section><h3>Anotações</h3><TextArea aria-label="Anotações" rows={12} value={d.notas ?? ''} onCommit={v => set('notas', v)} /></section>}
    </fieldset>
    {edit && tab === 'ficha' && <section className="test">
      <div className="test-pool"><div>{pool.flatMap(p => Array.from({ length: p.count }, (_, i) => <Die key={p.die + i} die={p.die} value={Number(p.die.slice(1))} size={30} />))}</div>
        <Check checked={secret} onChange={setSecret}>Secreta</Check>
        <button className="primary" disabled={!pool.length} onClick={roll}>Rolar {label}</button></div>
      <div className="row">
        {['d6', 'd10', 'd12'].map(k => <span key={k} className="inline">{k} <Stepper label={`${k} extra`} min={k === 'd12' ? 0 : -5} max={10} value={extra[k]} onChange={v => setExtra({ ...extra, [k]: v })} /></span>)}
        <span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={keep} onChange={setKeep} /></span>
      </div></section>}
  </div>
}
