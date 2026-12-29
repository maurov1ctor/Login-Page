import type { Point, Scene, Wall } from '../../shared/types.ts'
import { uploadFile } from './api.ts'
import { blankSceneData } from './defaults.ts'

const MAX_SIDE = 12_000
async function measure(f: Blob) {
  try { const b = await createImageBitmap(f); const r = { w: b.width, h: b.height }; b.close(); return r } catch { throw new Error('Não consegui abrir esta imagem.') }
}
const cleanName = (n: string) => n.replace(/\.\w+$/, '').replace(/[\[(]?\b\d{1,3}\s?x\s?\d{1,3}\b[\])]?/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Novo mapa'

/** Transforma um arquivo em cena. Imagens comuns ou Universal VTT (Dungeondraft, DungeonFog e outros). */
export async function importMap(tableId: string, f: File): Promise<Scene> {
  if (/\.(dd2vtt|uvtt|df2vtt)$/i.test(f.name)) return universal(tableId, f)
  if (!f.type.startsWith('image/')) throw new Error('Use uma imagem ou um arquivo .dd2vtt ou .uvtt.')
  const { w, h } = await measure(f)
  const a = await uploadFile(tableId, f)
  const k = Math.min(1, MAX_SIDE / Math.max(w, h))
  const base = blankSceneData(cleanName(f.name), 0)
  // Muitos mapas trazem o tamanho no nome: "Metrô 30x20.jpg"
  const cols = Number(/\b(\d{1,3})\s?x\s?\d{1,3}\b/i.exec(f.name)?.[1]) || 0
  const size = cols >= 5 ? (w * k) / cols : Math.max(35, Math.round((Math.max(w, h) * k) / 30))
  return { ...base, bg: `/uploads/${a.id}`, width: Math.max(100, Math.round(w * k)), height: Math.max(100, Math.round(h * k)), grid: { ...base.grid, size: Math.max(10, Math.min(1000, size)) } }
}

async function universal(tableId: string, f: File): Promise<Scene> {
  let d: any
  try { d = JSON.parse(await f.text()) } catch { throw new Error('Este arquivo está corrompido.') }
  const res = d?.resolution, ppg = Number(res?.pixels_per_grid)
  if (typeof d?.image !== 'string' || !(ppg > 0)) throw new Error('Este arquivo não tem um mapa dentro.')
  const bin = Uint8Array.from(atob(d.image.replace(/^data:[^,]+,/, '')), c => c.charCodeAt(0))
  const blob = new File([bin], f.name.replace(/\.\w+$/, '.png'))
  const { w, h } = await measure(blob)
  const a = await uploadFile(tableId, blob)
  const k = Math.min(1, MAX_SIDE / Math.max(w, h)), size = Math.max(10, Math.min(1000, ppg * k))
  const ox = Number(res.map_origin?.x) || 0, oy = Number(res.map_origin?.y) || 0
  const at = (p: any): Point => ({ x: (Number(p?.x) - ox) * size, y: (Number(p?.y) - oy) * size })
  const good = (x: Wall) => [x.a.x, x.a.y, x.b.x, x.b.y].every(Number.isFinite)
  const walls: Wall[] = [...(d.line_of_sight ?? []), ...(d.objects_line_of_sight ?? [])].flatMap((line: any[]) => line.slice(1).map((p, i) => ({ a: at(line[i]), b: at(p) })))
  for (const p of d.portals ?? []) if (p.bounds?.length === 2) walls.push({ a: at(p.bounds[0]), b: at(p.bounds[1]), door: true, open: p.closed === false })
  const base = blankSceneData(cleanName(f.name), 0)
  return { ...base, bg: `/uploads/${a.id}`, width: Math.round(w * k), height: Math.round(h * k), grid: { ...base.grid, size, visible: false }, walls: walls.filter(good).slice(0, 3000), vision: walls.length > 0 }
}
