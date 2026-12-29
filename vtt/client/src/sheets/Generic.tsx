import { Dices, Plus, Trash2 } from 'lucide-react'
import type { Doc, Sheet } from '../../../shared/types.ts'
import { Access, NameField, Portrait } from './parts.tsx'
import { useConn, type TableConn } from '../store.ts'
import { NumInput, TextArea, TextInput } from '../ui.tsx'
import type { SheetProps } from './index.ts'

/** @Nome na fórmula vira o valor do campo; nomes longos primeiro para não casar pela metade. */
export function rollField(conn: TableConn, doc: Doc<Sheet>, c: any) {
  let f = String(c.formula || '1d20')
  for (const o of [...(doc.data.data.campos ?? [])].sort((a, b) => b.nome.length - a.nome.length)) if (o.nome) f = f.replaceAll('@' + o.nome, String(o.valor))
  conn.op({ op: 'roll', formula: f.replace(/\+\s*-/g, '-').replace(/-\s*-/g, '+'), numeric: true, label: c.nome, as: doc.data.name })
}
export function GenericSheet({ doc, edit, set }: SheetProps) {
  const conn = useConn()
  const d = doc.data.data
  const campos: any[] = d.campos ?? [], recursos: any[] = d.recursos ?? []
  const change = (key: string, list: any[], i: number, p: object) => set(key, list.map((x, n) => (n === i ? { ...x, ...p } : x)))
  return <div className="sheet">
    <fieldset disabled={!edit} className="sheet-head"><Portrait doc={doc} edit={edit} /><div><NameField doc={doc} edit={edit} /><Access doc={doc} edit={edit} /></div></fieldset>
    <fieldset disabled={!edit} className="bare">
    <h3>Recursos</h3>
    <ul className="lines">{recursos.map((r, i) => <li key={i}>
      <TextInput aria-label="Nome do recurso" value={r.nome} onCommit={nome => change('recursos', recursos, i, { nome })} />
      <NumInput aria-label="Atual" value={r.atual} onCommit={atual => change('recursos', recursos, i, { atual })} /><span>de</span>
      <NumInput aria-label="Máximo" min={1} value={r.max} onCommit={max => change('recursos', recursos, i, { max })} />
      <button className="icon" aria-label={`Tirar ${r.nome}`} onClick={() => set('recursos', recursos.filter((_, n) => n !== i))}><Trash2 size={15} /></button></li>)}</ul>
    <button onClick={() => set('recursos', [...recursos, { nome: 'Recurso', atual: 5, max: 5 }])}><Plus size={15} />Recurso</button>
    <h3>Campos</h3>
    <ul className="lines">{campos.map((c, i) => <li key={i}>
      <TextInput aria-label="Nome do campo" value={c.nome} onCommit={nome => change('campos', campos, i, { nome })} />
      <NumInput aria-label="Valor" value={c.valor} onCommit={valor => change('campos', campos, i, { valor })} />
      <TextInput aria-label="Fórmula" placeholder="1d20+@Atributo" value={c.formula} onCommit={formula => change('campos', campos, i, { formula })} />
      <button className="icon" aria-label={`Rolar ${c.nome}`} onClick={() => rollField(conn, doc, c)}><Dices size={17} /></button>
      <button className="icon" aria-label={`Tirar ${c.nome}`} onClick={() => set('campos', campos.filter((_, n) => n !== i))}><Trash2 size={15} /></button></li>)}</ul>
    <button onClick={() => set('campos', [...campos, { nome: 'Campo', valor: 0, formula: '' }])}><Plus size={15} />Campo</button>
    <h3>Anotações</h3><TextArea aria-label="Anotações" rows={6} value={d.notas ?? ''} onCommit={v => set('notas', v)} />
    </fieldset></div>
}
