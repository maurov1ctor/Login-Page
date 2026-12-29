import { useConn } from '../store.ts'
import { Check, TextInput } from '../ui.tsx'
import { ImagePick } from '../panels/Lists.tsx'
import { SHEETS } from './index.ts'
import { GenericSheet } from './Generic.tsx'

export function SheetView({ id }: { id: string }) {
  const conn = useConn()
  const doc = conn.get('sheet', id)
  if (!doc) return <p className="empty">Esta ficha não está mais disponível.</p>
  const s = doc.data
  const edit = conn.ownsSheet(s)
  const Body = SHEETS[conn.system.id] ?? GenericSheet
  return (
    <div className="sheet">
      <div className="sheet-head">
        <div className="portrait">{s.img ? <img src={s.img} alt={`Retrato de ${s.name}`} /> : <span aria-hidden>{s.name[0]}</span>}</div>
        <div>
          <TextInput className="sheet-name" aria-label="Nome" readOnly={!edit} maxLength={80} value={s.name} onCommit={v => v.trim() && conn.update(id, { name: v })} />
          {edit && <div className="row">
            <ImagePick label="Retrato" onPick={img => conn.update(id, { img })} />
            <Check checked={s.shared} onChange={v => conn.update(id, { shared: v })}>Todos podem ver</Check>
            {conn.gm && <label className="inline">Dono<select value={s.owners[0] ?? ''} onChange={e => conn.update(id, { owners: e.target.value ? [e.target.value] : [] })}>
              <option value="">Só o mestre</option>{conn.members.filter(m => m.role === 'jogador').map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
          </div>}
        </div>
      </div>
      <fieldset disabled={!edit} className="bare"><Body doc={doc} edit={edit} set={(p, v) => conn.update(id, { [`data.${p}`]: v })} /></fieldset>
    </div>)
}
