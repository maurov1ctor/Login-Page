import { useConn } from '../store.ts'
import { GenericSheet } from './Generic.tsx'
import { SHEETS } from './index.ts'

export function SheetView({ id }: { id: string }) {
  const conn = useConn()
  const doc = conn.get('sheet', id)
  if (!doc) return <p className="empty">Esta ficha não está mais disponível.</p>
  const Body = SHEETS[conn.system.id] ?? GenericSheet
  return <Body doc={doc} edit={conn.ownsSheet(doc.data)} set={(p, v) => conn.update(id, { [`data.${p}`]: v })} />
}
