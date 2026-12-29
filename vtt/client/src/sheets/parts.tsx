import type { ReactNode } from 'react'
import { ImagePick } from '../panels/Lists.tsx'
import { useConn } from '../store.ts'
import { Check, TextInput } from '../ui.tsx'
import type { SheetProps } from './index.ts'

type Part = Pick<SheetProps, 'doc' | 'edit'>
/** Peças comuns a qualquer ficha; cada sistema as arruma do seu jeito. */
export function Portrait({ doc, edit, children }: Part & { children?: ReactNode }) {
  const conn = useConn(), { img, name } = doc.data
  return <div className="portrait">{img ? <img src={img} alt={`Retrato de ${name}`} /> : <span aria-hidden>{name[0]}</span>}{children}
    {edit && <ImagePick label={img ? 'Trocar imagem' : 'Imagem'} onPick={img => conn.update(doc.id, { img })} />}</div>
}
export function NameField({ doc, edit }: Part) {
  const conn = useConn()
  return <TextInput className="sheet-name" aria-label="Nome" readOnly={!edit} maxLength={80} value={doc.data.name} onCommit={v => v.trim() && conn.update(doc.id, { name: v })} />
}
export function Access({ doc, edit }: Part) {
  const conn = useConn(), s = doc.data
  if (!edit) return null
  return <div className="row access">
    <Check checked={s.shared} onChange={v => conn.update(doc.id, { shared: v })}>Todos podem ver</Check>
    {conn.gm && <label className="inline">Dono<select value={s.owners[0] ?? ''} onChange={e => conn.update(doc.id, { owners: e.target.value ? [e.target.value] : [] })}>
      <option value="">Só o mestre</option>{conn.members.filter(m => m.role === 'jogador').map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
  </div>
}
