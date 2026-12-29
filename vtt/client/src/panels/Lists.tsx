import { DoorOpen, EyeOff, Flag, MapPin, Megaphone, Plus, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { blankSceneData } from '../defaults.ts'
import type { Scene } from '../../../shared/types.ts'
import { api, uploadFile, type Asset } from '../api.ts'
import { importMap } from '../import.ts'
import { Ruins } from '../Ruins.tsx'
import { useConn } from '../store.ts'
import { Check, NumInput, TextArea, TextInput } from '../ui.tsx'

export const setDrag = (e: DragEvent, v: { sheetId?: string; img?: string; name: string }) => {
  e.dataTransfer.setData('application/x-mesa', JSON.stringify(v)); e.dataTransfer.effectAllowed = 'copy'
}
export function ImagePick({ onPick, label = 'Escolher imagem', audio }: { onPick: (url: string, name: string) => void; label?: string; audio?: boolean }) {
  const conn = useConn()
  const [busy, setBusy] = useState(false)
  return (
    <label className={`button ${busy ? 'busy' : ''}`}><Upload size={15} />{busy ? 'Enviando…' : label}
      <input type="file" className="sr" accept={audio ? 'audio/*' : 'image/png,image/jpeg,image/webp,image/gif'} disabled={busy} onChange={async e => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        setBusy(true)
        try { const a = await uploadFile(conn.id, f); onPick(`/uploads/${a.id}`, f.name.replace(/\.\w+$/, '')) } catch (err) { conn.notify((err as Error).message) }
        setBusy(false)
      }} /></label>)
}

export function Sheets({ open, place }: { open: (id: string) => void; place: (v: { sheetId: string; name: string }) => void }) {
  const conn = useConn()
  const sheets = conn.list('sheet').sort((a, b) => a.data.name.localeCompare(b.data.name))
  const types = conn.system.sheetTypes.filter(t => conn.gm || !t.gmOnly)
  const add = async (type: string, label: string) => open(await conn.create('sheet', {
    type, name: `${label} sem nome`, img: null, owners: conn.gm ? [] : [conn.me.id], shared: false, data: conn.system.newSheet(type),
  }))
  return (
    <div className="panel">
      <div className="row">{types.map(t => <button key={t.id} onClick={() => add(t.id, t.label)}><Plus size={15} />{t.label}</button>)}</div>
      {!sheets.length && <p className="empty">Nenhuma ficha ainda. Crie uma acima e arraste para o mapa.</p>}
      <ul className="cards">{sheets.map(s => (
        <li key={s.id} draggable onDragStart={e => setDrag(e, { sheetId: s.id, name: s.data.name })}>
          <button className="card" onClick={() => open(s.id)}>
            {s.data.img ? <img src={s.data.img} alt="" /> : <span className="avatar">{s.data.name[0]}</span>}
            <span><b>{s.data.name}</b><small>{conn.system.sheetTypes.find(t => t.id === s.data.type)?.label}{s.data.owners.length ? `, de ${s.data.owners.map(o => conn.members.find(m => m.id === o)?.name ?? '?').join(' e ')}` : ''}</small></span>
          </button>
          {conn.ownsSheet(s.data) && <button className="icon" aria-label={`Colocar ${s.data.name} no mapa`} title="Colocar no mapa" onClick={() => place({ sheetId: s.id, name: s.data.name })}><MapPin size={16} /></button>}
          {conn.gm && <button className="icon" aria-label={`Apagar ${s.data.name}`} onClick={() => confirm(`Apagar a ficha de ${s.data.name}?`) && conn.remove(s.id)}><Trash2 size={16} /></button>}
        </li>))}</ul>
    </div>)
}

export function Scenes({ viewing, view, markSpawn }: { viewing: string | null; view: (id: string) => void; markSpawn: () => void }) {
  const conn = useConn()
  const [bring, setBring] = useState(true)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const scenes = conn.list('scene').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0))
  const cur = conn.get('scene', viewing)
  const s = cur?.data
  const set = (patch: Record<string, unknown>) => conn.update(viewing!, patch)
  const bringIn = async (files: File[]) => {
    let last = ''
    for (const [i, f] of files.entries()) {
      setBusy(files.length > 1 ? `Importando ${i + 1} de ${files.length}…` : 'Importando…')
      try { last = await conn.create('scene', { ...await importMap(conn.id, f), order: Date.now() / 1000 + i }) } catch (e) { conn.notify(`${f.name}: ${(e as Error).message}`) }
    }
    setBusy('')
    if (last) { view(last); markSpawn() }
  }
  const cols = s ? Math.round(s.width / s.grid.size * 10) / 10 : 0
  return (
    <div className="panel">
      <button className={`dropzone ${over ? 'over' : ''}`} disabled={!!busy} onClick={() => pick.current!.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); void bringIn([...e.dataTransfer.files]) }}>
        <Upload size={22} /><b>{busy || 'Importar mapas'}</b><small>Solte imagens aqui ou clique. Também aceita .dd2vtt e .uvtt, com paredes e portas.</small></button>
      <input ref={pick} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,.dd2vtt,.uvtt,.df2vtt" onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; void bringIn(f) }} />
      <Check checked={bring} onChange={setBring}>Levar o grupo junto ao trocar de cena</Check>
      <ul className="scenes">{scenes.map(d => {
        const live = d.id === conn.state.activeSceneId
        return (
          <li key={d.id} className={`${d.id === viewing ? 'on' : ''} ${live ? 'live' : ''}`}>
            <button className="scene-face" onClick={() => view(d.id)} aria-label={`Ver ${d.data.name}`} style={{ background: d.data.color }}>{d.data.bg ? <img src={d.data.bg} alt="" loading="lazy" /> : <Ruins seed={d.id} />}<b>{d.data.name}</b>{live && <em>O grupo está aqui</em>}</button>
            {!live && <div className="row"><button className="primary" onClick={() => { conn.op({ op: 'travel', id: d.id, bring }); view(d.id) }}><DoorOpen size={16} />{bring ? 'Ir para cá com o grupo' : 'Abrir para todos'}</button>
              <button className="icon" aria-label={`Apagar ${d.data.name}`} onClick={() => confirm(`Apagar a cena ${d.data.name} e tudo que está nela?`) && conn.remove(d.id)}><Trash2 size={16} /></button></div>}
          </li>)
      })}</ul>
      <button onClick={async () => { view(await conn.create('scene', blankSceneData(`Cena ${scenes.length + 1}`, Date.now() / 1000))); markSpawn() }}><Plus size={15} />Cena sem mapa</button>
      {s && <section className="settings" key={viewing}><h3>Ajustes de {s.name}</h3>
        <label>Nome<TextInput value={s.name} onCommit={v => v.trim() && set({ name: v })} /></label>
        <div className="row"><button onClick={markSpawn}><Flag size={15} />{s.spawn ? 'Mudar a chegada do grupo' : 'Marcar a chegada do grupo'}</button>
          {viewing === conn.state.activeSceneId && <button onClick={() => conn.op({ op: 'travel', id: viewing, bring: true })}>Reunir o grupo na chegada</button>}</div>
        <label>Quantas células o mapa tem de largura?<NumInput min={1} max={500} value={cols} onCommit={v => set({ 'grid.size': Math.max(10, Math.min(1000, s.width / v)) })} /></label>
        <label>Grade<select value={s.grid.type} onChange={e => set({ 'grid.type': e.target.value })}><option value="square">Quadrada</option><option value="hex">Hexagonal</option><option value="none">Sem grade</option></select></label>
        <Check checked={s.grid.visible} onChange={v => set({ 'grid.visible': v })}>Mostrar a grade</Check>
        <Check checked={s.fog.enabled} onChange={v => set({ 'fog.enabled': v })}>Névoa: você revela as áreas aos poucos</Check>
        <Check checked={s.vision} onChange={v => set({ vision: v })}>Visão: cada um vê só o que a própria peça enxerga</Check>
        <details className="settings"><summary>Ajustes finos</summary>
          <div className="row"><ImagePick label={s.bg ? 'Trocar imagem' : 'Colocar imagem'} onPick={url => fitToImage(url, s, set)} />{s.bg && <button className="link" onClick={() => set({ bg: null })}>Tirar imagem</button>}</div>
          <div className="grid2">
            <label>Largura (px)<NumInput min={100} max={20000} value={s.width} onCommit={v => set({ width: v })} /></label>
            <label>Altura (px)<NumInput min={100} max={20000} value={s.height} onCommit={v => set({ height: v })} /></label>
            <label>Mover grade X<NumInput value={s.grid.offX} onCommit={v => set({ 'grid.offX': v })} /></label>
            <label>Mover grade Y<NumInput value={s.grid.offY} onCommit={v => set({ 'grid.offY': v })} /></label>
            <label>Cada célula vale<NumInput min={0.01} max={10000} value={s.cellDist} onCommit={v => set({ cellDist: v })} /></label>
            <label>Unidade<TextInput maxLength={12} value={s.cellUnit} onCommit={v => set({ cellUnit: v })} /></label>
          </div>
          <label>Cor do chão<input type="color" value={s.color} onChange={e => set({ color: e.target.value })} /></label>
          <Check checked={s.snap} onChange={v => set({ snap: v })}>Encaixar peças na grade</Check></details>
      </section>}
    </div>)
}
function fitToImage(url: string, s: Scene, set: (p: Record<string, unknown>) => void) {
  const i = new Image()
  i.onload = () => { const k = Math.min(1, 12000 / Math.max(i.naturalWidth, i.naturalHeight)); set({ bg: url, width: Math.max(100, Math.round(i.naturalWidth * k)), height: Math.max(100, Math.round(i.naturalHeight * k)) }) }
  i.onerror = () => set({ bg: url, width: s.width })
  i.src = url
}

export function Journals({ open }: { open: (id: string) => void }) {
  const conn = useConn()
  const items = conn.list('journal').sort((a, b) => a.data.title.localeCompare(b.data.title))
  return (
    <div className="panel">
      <button onClick={async () => open(await conn.create('journal', { title: 'Nova anotação', body: '', img: null, shared: false }))}><Plus size={15} />Nova anotação</button>
      {!items.length && <p className="empty">{conn.gm ? 'Guarde aqui segredos, cartas e pistas. Você decide quando mostrar.' : 'Suas anotações ficam só com você. O que o mestre mostrar também aparece aqui.'}</p>}
      <ul className="cards">{items.map(j => (
        <li key={j.id}><button className="card" onClick={() => open(j.id)}><span><b>{j.data.title}</b><small>{j.data.shared ? 'Todos veem' : 'Só você vê'}</small></span></button></li>))}</ul>
    </div>)
}
export function JournalView({ id, close }: { id: string; close: () => void }) {
  const conn = useConn()
  const j = conn.get('journal', id)?.data
  if (!j) return <p className="empty">Este item não está mais disponível.</p>
  const edit = conn.gm || j.by === conn.me.id
  return (
    <div className="journal">
      {j.img && <img src={j.img} alt="" />}
      {edit ? <>
        <label>Título<TextInput maxLength={120} value={j.title} onCommit={v => conn.update(id, { title: v })} /></label>
        <label>Texto<TextArea rows={10} value={j.body} onCommit={v => conn.update(id, { body: v })} /></label>
        <div className="row">
          <ImagePick label={j.img ? 'Trocar imagem' : 'Adicionar imagem'} onPick={img => conn.update(id, { img })} />
          {conn.gm && <button className="primary" onClick={() => conn.op({ op: 'show', id })}><Megaphone size={15} />Mostrar a todos</button>}
          {conn.gm && j.shared && j.by === conn.me.id && <button onClick={() => conn.update(id, { shared: false })}><EyeOff size={15} />Esconder de novo</button>}
          <button onClick={() => { if (confirm('Apagar esta anotação?')) { conn.remove(id); close() } }}><Trash2 size={15} />Apagar</button>
        </div></> : <p className="body">{j.body}</p>}
    </div>)
}

export function Library({ place, version }: { place: (v: { img: string; name: string }) => void; version: number }) {
  const conn = useConn()
  const [items, setItems] = useState<Asset[] | null>(null)
  const load = () => api<{ assets: Asset[] }>('GET', `/tables/${conn.id}/assets`).then(r => setItems(r.assets), e => conn.notify(e.message))
  useEffect(() => { void load() }, [version])
  const multi = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="panel">
      <button disabled={busy} onClick={() => multi.current!.click()}><Upload size={15} />{busy ? 'Enviando…' : 'Enviar arquivos'}</button>
      <input ref={multi} type="file" multiple hidden accept="image/*,audio/*" onChange={async e => {
        const files = [...e.target.files ?? []]
        e.target.value = ''; setBusy(true)
        for (const f of files) try { await uploadFile(conn.id, f) } catch (err) { conn.notify(`${f.name}: ${(err as Error).message}`) }
        setBusy(false); void load()
      }} />
      {items?.length === 0 && <p className="empty">Envie mapas, retratos e áudios. Arraste uma imagem para o mapa e ela vira peça.</p>}
      <ul className="thumbs">{items?.map(a => {
        const url = `/uploads/${a.id}`, name = a.name.replace(/\.\w+$/, ''), image = a.mime.startsWith('image')
        return (
          <li key={a.id} draggable={image} onDragStart={e => setDrag(e, { img: url, name })}>
            {image ? <button aria-label={`Colocar ${name} no mapa`} onClick={() => place({ img: url, name })}><img src={url} alt="" loading="lazy" /></button>
              : <button aria-label={`Tocar ${name}`} className="audio" onClick={() => conn.op({ op: 'music', action: 'add', url, title: name, play: true })}>Tocar</button>}
            <span title={a.name}>{name}</span>
            <button className="icon" aria-label={`Apagar ${name}`} onClick={() => confirm(`Apagar ${a.name}? Peças e cenas que usam o arquivo ficam sem imagem.`) && api('DELETE', `/tables/${conn.id}/assets/${a.id}`).then(load, e => conn.notify(e.message))}><Trash2 size={14} /></button>
          </li>)
      })}</ul>
    </div>)
}
