import { Check as Tick, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CABO_TOTAL, CONHECIMENTOS, INSTINTOS, NIVEIS_SAUDE, PRATICAS, saude, TIPOS_ASSIMILACAO } from '../../../shared/systems/assimilacao.ts'
import { Die, Glyph } from '../glyphs.tsx'
import { useConn } from '../store.ts'
import { Check, Stepper, TextArea, TextInput } from '../ui.tsx'
import { Branches } from './Branches.tsx'
import type { SheetProps } from './index.ts'
import { Access, NameField, Portrait } from './parts.tsx'

const TABS = { ficha: 'Ficha', assimilacoes: 'Assimilações', notas: 'Anotações' }
const GROUPS = [['instintos', 'Instintos', INSTINTOS], ['conhecimentos', 'Conhecimentos', CONHECIMENTOS], ['praticas', 'Práticas', PRATICAS]] as const
type Apt = { group: 'conhecimentos' | 'praticas'; key: string } | null
type Entry = { nome: string; texto: string; tipo?: string }

function Entries({ title, items, add, kinds, extra, onChange }: { title: string; items: Entry[]; add: string; kinds?: boolean; extra?: ReactNode; onChange: (v: Entry[]) => void }) {
  const edit = (i: number, p: object) => onChange(items.map((x, n) => (n === i ? { ...x, ...p } : x)))
  return <section><header><h3>{title}</h3>{extra}<button aria-label={`Incluir ${add}`} className="icon" onClick={() => onChange([...items, { nome: '', texto: '', ...(kinds && { tipo: 'evolutiva' }) }])}><Plus size={17} /></button></header>
    <ul className="entries">{items.map((x, i) => <li key={i}>
      <TextInput aria-label="Nome" placeholder="Nome" value={x.nome} onCommit={nome => edit(i, { nome })} />
      {kinds && <span className="kind"><Glyph k={TIPOS_ASSIMILACAO.find(t => t[0] === x.tipo)?.[2] || '✦'} size={18} /><select aria-label="Categoria" value={x.tipo ?? 'evolutiva'} onChange={e => edit(i, { tipo: e.target.value })}>{TIPOS_ASSIMILACAO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></span>}
      <button className="icon" aria-label={`Tirar ${x.nome || 'item'}`} onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 size={15} /></button>
      <TextArea aria-label="Descrição" placeholder="Efeito" rows={1} value={x.texto} onCommit={texto => edit(i, { texto })} /></li>)}</ul></section>
}
const Tri = ({ up }: { up?: boolean }) => <svg viewBox="0 0 20 18" aria-hidden><path d={up ? 'M10 2 18 16H2z' : 'M10 16 18 2H2z'} /></svg>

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
  const [spend, setSpend] = useState<Record<string, boolean>>({})
  const [second, setSecond] = useState('')
  const s = saude(d), dano = s.max - s.resta
  const val = (g: string, k: string) => Number(d[g]?.[k]) || 0
  const cabo = { assimilacao: 1, ...d.cabo }
  const det = CABO_TOTAL - cabo.assimilacao
  // Os pontos nunca passam do nível
  const pd = Math.max(0, Math.min(det, cabo.pontosDeterminacao ?? det)), pa = Math.max(0, Math.min(cabo.assimilacao, cabo.pontosAssimilacao ?? cabo.assimilacao))
  const level = (n: number) => { // perder um nível abre o de baixo cheio
    const down = n < det
    set('cabo.assimilacao', CABO_TOTAL - n)
    set('cabo.pontosDeterminacao', down ? n : pd + 1)
    set('cabo.pontosAssimilacao', down ? pa + 1 : Math.min(pa, CABO_TOTAL - n))
  }

  // Agir por Instinto: 1 ponto de Assimilação ou, sem nenhum, 2 de Determinação
  const canInstinct = infectado && (pa > 0 || pd >= 2)
  const instinct = !!spend.instinto && canInstinct
  const instinctDet = instinct && !pa ? 2 : 0
  const costs = { empenho: 1, perseveranca: 1 }
  const free = (k: keyof typeof costs) => pd - instinctDet - Object.entries(costs).reduce((t, [n, c]) => t + (n !== k && spend[n] ? c : 0), 0) >= costs[k]
  const effort = infectado && !!spend.empenho && free('empenho')
  const persist = infectado && !!spend.perseveranca && !!s.penalidade && s.nivel >= 3 && free('perseveranca')
  const origins = (['evento', 'ocupacao'] as const).filter(k => spend[k] && !d.usadas?.[k])
  const other = second || inst || 'influencia'
  const base = (inst ? val('instintos', inst) : 0) + (instinct ? val('instintos', other) : 0) + extra.d6
  const pool = [
    { die: 'd6', count: instinct ? 0 : Math.max(0, base) },
    { die: 'd10', count: Math.max(0, (apt && !instinct ? val(apt.group, apt.key) : 0) + extra.d10) },
    { die: 'd12', count: extra.d12 + (instinct ? Math.max(0, base) : 0) },
  ].filter(p => p.count)
  const kept = keep + Number(effort) + Number(instinct) + origins.length
  const names = { ...INSTINTOS } as Record<string, string>
  const label = [inst && names[inst], instinct ? names[other] : apt && ({ conhecimentos: CONHECIMENTOS, praticas: PRATICAS } as any)[apt.group][apt.key]].filter(Boolean).join(' + ')
  const roll = () => {
    conn.op({ op: 'roll', pool, keep: kept, label: label + (instinct ? ', por instinto' : ''), secret, penalty: persist ? 0 : s.penalidade, penaltyCancel: s.anula, as: doc.data.name })
    const cost = Number(effort) + Number(persist) + instinctDet
    if (cost) set('cabo.pontosDeterminacao', pd - cost)
    if (instinct && pa) set('cabo.pontosAssimilacao', pa - 1)
    for (const k of origins) set(`usadas.${k}`, true)
    setExtra({ d6: 0, d10: 0, d12: 0 }); setKeep(1); setSpend({})
  }
  const toggle = (k: string, name: string, off: boolean, cost: ReactNode, title: string) => <button key={k} className="use" title={title} disabled={off} aria-pressed={!off && !!spend[k]} onClick={() => setSpend({ ...spend, [k]: !spend[k] })}>{name}{cost}</button>
  const chosen = (g: string, k: string) => (g === 'instintos' ? inst === k : apt?.group === g && apt.key === k)
  const choose = (g: string, k: string) => (g === 'instintos' ? setInst(inst === k ? null : k) : setApt(chosen(g, k) ? null : { group: g as any, key: k }))
  const ten = Array.from({ length: CABO_TOTAL }, (_, i) => i)
  const field = (k: string, name: string, value: string, origin?: boolean) => <div className="line">
    <label>{name}<TextInput value={value} onCommit={v => set(k, v)} /></label>
    {origin && <button className="ring used" title="Usada nesta sessão" aria-label={`${name} usada nesta sessão`} aria-pressed={!!d.usadas?.[k]} onClick={() => set(`usadas.${k}`, !d.usadas?.[k])}>{d.usadas?.[k] && <Tick size={16} />}</button>}</div>

  return <div className="asm">
    {/* Borda irregular de tinta */}
    <svg className="defs" aria-hidden><filter id="tinta"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale="3.2" xChannelSelector="R" yChannelSelector="G" /></filter></svg>
    <Branches seed={doc.id} level={infectado ? cabo.assimilacao : 5} />
    <fieldset disabled={!edit} className="asm-head">
      <Portrait doc={doc} edit={edit} />
      <div>
        <NameField doc={doc} edit={edit} />
        {infectado && <>
          {field('evento', 'Evento marcante', d.evento ?? '', true)}
          {field('ocupacao', 'Ocupação', d.ocupacao || d.posicao || '', true)}
          {field('geracao', 'Geração', d.geracao ?? '')}</>}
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
          {([['Pessoais', 'pessoal1', 'pessoal2'], ['Coletivo', 'coletivo']] as const).map(([n, ...keys]) => <div key={n}><h4>{n}</h4>{keys.map((k, i) => <TextInput key={k} aria-label={`${n} ${i + 1}`} value={d.propositos?.[k] ?? ''} onCommit={v => set(`propositos.${k}`, v)} />)}</div>)}</div></section>}
        </div>
        <div className="asm-col">
          {infectado && <section className="tug">
            <div className="tug-row"><h3>Determinação</h3><span className="level"><button aria-label="Menos Determinação" disabled={det <= 0} onClick={() => level(det - 1)}>−</button><output className="ring">{det}</output><button aria-label="Mais Determinação" disabled={det >= CABO_TOTAL} onClick={() => level(det + 1)}>+</button></span></div>
            <div className="tris det" role="group" aria-label={`Pontos de Determinação: ${pd}`}>{ten.map(i => { const n = i + 1; return <button key={i} disabled={n > det} className={`${n <= pd ? 'full' : ''} ${n <= det ? '' : 'out'}`} aria-label={`Determinação, ponto ${n}`} aria-pressed={n <= pd} onClick={() => set('cabo.pontosDeterminacao', pd === n ? n - 1 : n)}><Tri up /></button> })}</div>
            <div className="tris ass" role="group" aria-label={`Pontos de Assimilação: ${pa}`}>{ten.map(i => { const n = CABO_TOTAL - i; return <button key={i} disabled={n > cabo.assimilacao} className={`${n <= pa ? 'full' : ''} ${n <= cabo.assimilacao ? '' : 'out'}`} aria-label={`Assimilação, ponto ${n}`} aria-pressed={n <= pa} onClick={() => set('cabo.pontosAssimilacao', pa === n ? n - 1 : n)}><Tri /></button> })}</div>
            <div className="tug-row end">{!pd && <span className="warn">Suscetível</span>}<h3>Assimilação</h3><span className="level"><button aria-label="Menos Assimilação" disabled={cabo.assimilacao <= 0} onClick={() => level(det + 1)}>−</button><output className="ring">{cabo.assimilacao}</output><button aria-label="Mais Assimilação" disabled={det <= 0} onClick={() => level(det - 1)}>+</button></span></div>
          </section>}
          <section><h3>Saúde</h3>
            <span className="stepper vital"><button aria-label="Sofrer 1 de dano" disabled={!s.resta} onClick={() => set('dano', dano + 1)}>−</button><output>{s.resta}/{s.max}</output><button aria-label="Curar 1" disabled={!dano} onClick={() => set('dano', dano - 1)}>+</button></span>
            <ol className="health">{NIVEIS_SAUDE.map((h, li) => { const n = 6 - li; return <li key={n} className={n === s.nivel ? 'on' : n > s.nivel ? 'gone' : ''} aria-current={n === s.nivel || undefined}>
              <b className="ring">{n}</b><div className="band"><span>{h.nome}</span>{!!h.perde && <span className="effect" role="img" aria-label={`Menos ${h.perde} Sucesso`}>−{h.perde}<Glyph k="S" size={16} /></span>}</div>
              <div className="boxes">{Array.from({ length: s.porNivel }, (_, i) => {
                const p = li * s.porNivel + s.porNivel - i, hurt = p <= dano // perde da direita para a esquerda
                return <button key={i} aria-label={`${h.nome}, ponto ${i + 1}${hurt ? ', perdido' : ''}`} className={hurt ? 'hurt' : ''} onClick={() => set('dano', dano === p ? p - 1 : p)} />
              })}</div></li> })}</ol>
            {s.nivel <= 2 && <p className="warn">{s.nivel ? 'Agir custa 1 ponto de Determinação' : 'Morto'}</p>}</section>
          <Entries title="Características" add="característica" items={d.caracteristicas ?? []} onChange={v => set('caracteristicas', v)} />
          {infectado && <Entries title="Equipamentos" add="equipamento" extra={<span className="slots-inv" role="group" aria-label="Espaços de inventário">{Array.from({ length: 9 }, (_, i) => { const n = i + 1, used = Number(d.espacos) || 0; return <button key={i} title={i < 3 ? 'Corpo' : 'Mochila'} aria-label={`Espaço ${n}, ${i < 3 ? 'corpo' : 'mochila'}`} aria-pressed={n <= used} onClick={() => set('espacos', used === n ? n - 1 : n)} /> })}</span>} items={d.inventario ?? []} onChange={v => set('inventario', v)} />}
        </div></>}
      {tab === 'assimilacoes' && <Entries title="Assimilações" add="assimilação" kinds extra={infectado && <button onClick={() => conn.op({ op: 'roll', pool: [{ die: 'd10', count: 1 }, { die: 'd12', count: cabo.assimilacao }], keep: 1 + cabo.assimilacao, label: 'Teste de Assimilação', secret, as: doc.data.name })}>Teste de Assimilação</button>} items={d.assimilacoes ?? []} onChange={v => set('assimilacoes', v)} />}
      {tab === 'notas' && <section><h3>Anotações</h3><TextArea aria-label="Anotações" rows={12} value={d.notas ?? ''} onCommit={v => set('notas', v)} /></section>}
    </fieldset>
    {edit && tab === 'ficha' && <section className="test">
      <div className="test-pool"><div>{pool.flatMap(p => Array.from({ length: p.count }, (_, i) => <Die key={p.die + i} die={p.die} value={Number(p.die.slice(1))} size={30} />))}</div>
        <Check checked={secret} onChange={setSecret}>Secreta</Check>
        <button className="primary" disabled={!pool.length} onClick={roll}>Rolar {label}</button></div>
      {infectado && <div className="row uses">
        {toggle('empenho', 'Empenho', !free('empenho'), <Tri up />, '1 ponto de Determinação, mantém +1 dado')}
        {!!s.penalidade && s.nivel >= 3 && toggle('perseveranca', 'Perseverança', !free('perseveranca'), <Tri up />, '1 ponto de Determinação, ignora o ferimento')}
        {toggle('evento', 'Evento marcante', !d.evento || !!d.usadas?.evento, null, 'Mantém +1 dado, uma vez por sessão')}
        {toggle('ocupacao', 'Ocupação', !(d.ocupacao || d.posicao) || !!d.usadas?.ocupacao, null, 'Mantém +1 dado, uma vez por sessão')}
        {toggle('instinto', 'Agir por instinto', !canInstinct, pa ? <Tri /> : <><Tri up /><Tri up /></>, 'Dois Instintos em d12, mantém +1 dado')}
        {instinct && <select aria-label="Segundo Instinto" value={other} onChange={e => setSecond(e.target.value)}>{Object.entries(INSTINTOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
      </div>}
      <div className="row">
        {['d6', 'd10', 'd12'].map(k => <span key={k} className="inline">{k} <Stepper label={`${k} extra`} min={k === 'd12' ? 0 : -5} max={10} value={extra[k]} onChange={v => setExtra({ ...extra, [k]: v })} /></span>)}
        <span className="inline">Manter <Stepper label="dados mantidos" min={1} max={10} value={kept} onChange={n => setKeep(keep + n - kept)} /></span>
      </div></section>}
  </div>
}
