import { BookOpen, Circle, CloudFog, Copy, DoorOpen, Eraser, Eye, EyeOff, Fence, FolderOpen, LogOut, Map as MapIcon, Maximize, MessageSquare, MousePointer2, Music, PanelRight, Pencil, Radio, RectangleHorizontal, Ruler, ScrollText, Settings, Slash, Swords, Trash2, Type, Users, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType, type DragEvent } from 'react'
import { snapCenter } from '../../shared/geometry.ts'
import { go, uploadFile } from './api.ts'
import { blankToken } from './defaults.ts'
import { MapEngine, STATUS, type Tool } from './map.ts'
import { Chat } from './panels/Chat.tsx'
import { Conflict } from './panels/Conflict.tsx'
import { ImagePick, Journals, JournalView, Library, Scenes, Sheets } from './panels/Lists.tsx'
import { MusicDock, MusicPanel } from './panels/Music.tsx'
import { TableSettings } from './panels/TableSettings.tsx'
import { SheetView } from './sheets/SheetWindow.tsx'
import { ConnContext, TableConn, useConn } from './store.ts'
import { Check, FloatingWindow, NumInput, TextInput } from './ui.tsx'

export function TableView({ id }: { id: string }) {
  const [conn, setConn] = useState<TableConn | null>(null)
  useEffect(() => { const c = new TableConn(id); setConn(c); return () => c.destroy() }, [id])
  return conn && <ConnContext value={conn}><Gate /></ConnContext>
}
function Gate() {
  const conn = useConn()
  if (conn.status === 'closed') return <div className="center-note"><p>{conn.closedReason || 'A mesa foi fechada.'}</p><button className="primary" onClick={() => go('/')}>Ver suas mesas</button></div>
  if (!conn.state) return <div className="center-note" role="status"><p>{conn.status === 'lost' ? 'Tentando conectar à mesa…' : 'Preparando a mesa…'}</p><button className="link" onClick={() => go('/')}>Ver suas mesas</button></div>
  return <Board />
}

type Tab = 'chat' | 'fichas' | 'conflito' | 'cenas' | 'musica' | 'diario' | 'arquivos' | 'mesa'
type Icon = ComponentType<{ size?: number }>
const TABS: { id: Tab; label: string; icon: Icon; gm?: boolean }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare }, { id: 'fichas', label: 'Fichas', icon: Users }, { id: 'conflito', label: 'Conflito', icon: Swords },
  { id: 'cenas', label: 'Cenas', icon: MapIcon, gm: true }, { id: 'musica', label: 'Música', icon: Music }, { id: 'diario', label: 'Diário', icon: BookOpen },
  { id: 'arquivos', label: 'Arquivos', icon: FolderOpen, gm: true }, { id: 'mesa', label: 'Mesa', icon: Settings },
]
const TOOLS: { id: Tool; label: string; icon: Icon; gm?: boolean; split?: boolean }[] = [
  { id: 'select', label: 'Selecionar e mover', icon: MousePointer2 }, { id: 'ruler', label: 'Régua', icon: Ruler }, { id: 'ping', label: 'Apontar no mapa', icon: Radio },
  { id: 'free', label: 'Desenhar', icon: Pencil, split: true }, { id: 'line', label: 'Linha', icon: Slash }, { id: 'rect', label: 'Retângulo', icon: RectangleHorizontal }, { id: 'circle', label: 'Círculo ou área', icon: Circle }, { id: 'text', label: 'Texto', icon: Type }, { id: 'erase', label: 'Apagar desenho', icon: Eraser },
  { id: 'reveal', label: 'Revelar névoa', icon: Eye, gm: true, split: true }, { id: 'hide', label: 'Cobrir com névoa', icon: CloudFog, gm: true }, { id: 'wall', label: 'Parede', icon: Fence, gm: true }, { id: 'door', label: 'Porta', icon: DoorOpen, gm: true },
]
const HINTS: Partial<Record<Tool, string>> = {
  reveal: 'Arraste para revelar uma área.', hide: 'Arraste para cobrir uma área.', wall: 'Arraste para criar uma parede. A borracha apaga.', door: 'Arraste para criar uma porta. Com a seta, clique nela para abrir ou fechar.',
  ruler: 'Arraste para medir. Todos veem.', ping: 'Clique para chamar atenção a um ponto.', erase: 'Clique em um desenho para apagar.',
}
interface Win { id: string; kind: 'sheet' | 'journal' }

function Board() {
  const conn = useConn()
  const { gm, state } = conn
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<MapEngine>(null!)
  const [tab, setTab] = useState<Tab>('chat')
  const [side, setSide] = useState(() => innerWidth > 760)
  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState('#e8c95c')
  const [selection, setSelection] = useState<string[]>([])
  const [wins, setWins] = useState<Win[]>([])
  const [viewId, setViewId] = useState<string | null>(null)
  const [files, setFiles] = useState(0)
  const [seen, setSeen] = useState(conn.messages.length)
  const sceneId = gm && conn.get('scene', viewId) ? viewId : state.activeSceneId
  const open = (kind: Win['kind']) => (id: string) => setWins(w => (w.some(x => x.id === id) ? w : [...w, { id, kind }]))
  const close = (id: string) => setWins(w => w.filter(x => x.id !== id))

  useEffect(() => {
    const e = (engine.current = new MapEngine(canvas.current!, conn))
    e.onSelect = () => setSelection([...e.selection])
    e.onOpen = open('sheet')
    return () => e.destroy()
  }, [])
  useEffect(() => { engine.current.sceneId = sceneId; engine.current.select([]) }, [sceneId])
  useEffect(() => { engine.current.tool = tool; engine.current.color = color; canvas.current!.style.cursor = tool === 'select' ? '' : 'crosshair' }, [tool, color])
  useEffect(() => { document.title = state.name; return () => { document.title = 'Mesa' } }, [state.name])
  useEffect(() => { if (conn.shown) open('journal')(conn.shown.id) }, [conn.shown?.key])
  const chatOpen = side && tab === 'chat'
  useEffect(() => { if (chatOpen) setSeen(conn.messages.length) }, [chatOpen, conn.messages.length])
  const [toast, setToast] = useState('')
  useEffect(() => { if (!conn.toast) return; setToast(conn.toast.text); const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t) }, [conn.toast?.key])

  const place = (v: { sheetId?: string; img?: string; name: string }, at = engine.current.center()) => {
    const s = conn.get('scene', sceneId)?.data
    if (!s) return
    const sheet = conn.get('sheet', v.sheetId)?.data
    const p = s.snap ? snapCenter(at, 1, s) : at
    void conn.create('token', { ...blankToken(sceneId!, sheet?.name ?? v.name, p.x, p.y), img: v.img ?? sheet?.img ?? null, sheetId: v.sheetId ?? null, vision: gm && sheet?.owners.length ? 12 : 0 })
  }
  const drop = async (e: DragEvent) => {
    e.preventDefault()
    const at = engine.current.toWorld(e.clientX, e.clientY)
    const raw = e.dataTransfer.getData('application/x-mesa')
    if (raw) return place(JSON.parse(raw), at)
    if (gm) for (const f of e.dataTransfer.files) try { const a = await uploadFile(conn.id, f); setFiles(n => n + 1); if (a.mime.startsWith('image')) place({ img: `/uploads/${a.id}`, name: f.name.replace(/\.\w+$/, '') }, at) } catch (err) { conn.notify((err as Error).message) }
  }
  const scene = conn.get('scene', sceneId)?.data
  const drawing = ['free', 'line', 'rect', 'circle', 'text'].includes(tool)
  const fogTool = tool === 'reveal' || tool === 'hide'
  const unread = conn.messages.length - seen
  const turn = state.combat.active ? state.combat.entries[state.combat.turn] : undefined
  return (
    <div className={`board ${side ? '' : 'wide'}`}>
      <div className="stage" onDragOver={e => e.preventDefault()} onDrop={drop}>
        <canvas ref={canvas} tabIndex={0} aria-label={`Mapa: ${scene?.name ?? ''}. Setas movem a peça selecionada, mais e menos aproximam, zero enquadra.`} />
        <div className="topbar">
          <button className="icon" aria-label="Sair da mesa" title="Voltar às suas mesas" onClick={() => go('/')}><LogOut size={17} /></button>
          <h1>{state.name}</h1>
          {scene && <span>{scene.name}</span>}
          {gm && sceneId !== state.activeSceneId && <button className="primary" onClick={() => conn.patchState({ activeSceneId: sceneId })}>Abrir para todos</button>}
        </div>
        {turn && <div className="turn" role="status">Rodada {state.combat.round}: vez de <b>{turn.name}</b></div>}
        <div className="tools" role="toolbar" aria-label="Ferramentas do mapa">
          {TOOLS.filter(t => gm || !t.gm).map(t => <button key={t.id} className={`icon ${t.split ? 'split' : ''}`} aria-pressed={tool === t.id} aria-label={t.label} title={t.label} onClick={() => setTool(t.id)}><t.icon size={19} /></button>)}
        </div>
        {(HINTS[tool] || drawing) && <div className="tool-opts">
          {drawing && ['#e8c95c', '#e2674a', '#9fc46a', '#8ea6dc', '#e6ecd6', '#16211d'].map(c => <button key={c} className="swatch" aria-label={`Cor ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}
          {HINTS[tool] && <span>{HINTS[tool]}</span>}
          {fogTool && <><button onClick={() => conn.update(sceneId!, { fog: { enabled: true, shapes: [] } })}>Cobrir tudo</button><button onClick={() => conn.update(sceneId!, { fog: { enabled: false, shapes: [] } })}>Tirar a névoa</button></>}
        </div>}
        <div className="zoom"><button className="icon" aria-label="Aproximar" onClick={() => engine.current.zoom(1.25)}><Plus size={17} /></button><button className="icon" aria-label="Afastar" onClick={() => engine.current.zoom(0.8)}><Minus size={17} /></button><button className="icon" aria-label="Enquadrar o mapa" onClick={() => engine.current.fit()}><Maximize size={16} /></button></div>
        {engine.current?.sceneId && engine.current.blind() && <p className="blind">Você ainda não enxerga nada aqui. O mestre precisa revelar a área ou dar visão à sua peça.</p>}
        {selection.length === 1 && <TokenCard key={selection[0]} id={selection[0]} open={open('sheet')} engine={engine.current} />}
        {conn.status === 'lost' && <p className="lost" role="alert">Conexão perdida. Reconectando…</p>}
        {toast && <p className="toast" role="alert">{toast}</p>}
      </div>
      <aside className="side" aria-label="Painéis">
        <nav>{TABS.filter(t => gm || !t.gm).map(t => <button key={t.id} aria-pressed={side && tab === t.id} onClick={() => { setSide(!(side && tab === t.id)); setTab(t.id) }}>
          <t.icon size={19} /><span>{t.label}</span>{t.id === 'chat' && unread > 0 && <em aria-label={`${unread} mensagens novas`}>{unread > 99 ? '99+' : unread}</em>}</button>)}
          <button className="toggle" aria-label={side ? 'Recolher painel' : 'Abrir painel'} onClick={() => setSide(!side)}><PanelRight size={19} /></button></nav>
        <div className="side-body">
          <h2>{TABS.find(t => t.id === tab)!.label}</h2>
          {tab === 'chat' && <Chat />}
          {tab === 'fichas' && <Sheets open={open('sheet')} place={place} />}
          {tab === 'conflito' && <Conflict selection={selection} />}
          {tab === 'cenas' && <Scenes viewing={sceneId} view={setViewId} />}
          {tab === 'musica' && <MusicPanel />}
          {tab === 'diario' && <Journals open={open('journal')} />}
          {tab === 'arquivos' && <Library place={place} version={files} />}
          {tab === 'mesa' && <TableSettings />}
          <MusicDock open={tab === 'musica'} />
        </div>
      </aside>
      {wins.map((w, i) => {
        const title = w.kind === 'sheet' ? conn.get('sheet', w.id)?.data.name : conn.get('journal', w.id)?.data.title
        return <FloatingWindow key={w.id} index={i} paper title={title ?? 'Indisponível'} width={w.kind === 'sheet' ? 720 : 460} onClose={() => close(w.id)}>
          {w.kind === 'sheet' ? <SheetView id={w.id} /> : <JournalView id={w.id} close={() => close(w.id)} />}</FloatingWindow>
      })}
    </div>)
}

function TokenCard({ id, open, engine }: { id: string; open: (id: string) => void; engine: MapEngine }) {
  const conn = useConn()
  const t = conn.get('token', id)?.data
  const [more, setMore] = useState(false)
  if (!t) return null
  const own = conn.ownsToken(t), gm = conn.gm
  const sheet = conn.get('sheet', t.sheetId)?.data
  const set = (p: Record<string, unknown>) => conn.update(id, p)
  return (
    <section className="token-card" aria-label={`Peça ${t.name}`}>
      <header><b>{t.name}</b>
        {sheet && <button className="icon" aria-label="Abrir ficha" title="Abrir ficha" onClick={() => open(t.sheetId!)}><ScrollText size={17} /></button>}
        {gm && <><button className="icon" aria-pressed={t.hidden} aria-label={t.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} title={t.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} onClick={() => set({ hidden: !t.hidden })}>{t.hidden ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          <button className="icon" aria-label="Duplicar" title="Duplicar" onClick={() => engine.duplicate()}><Copy size={16} /></button>
          <button className="icon" aria-label="Apagar peça" title="Apagar peça" onClick={() => { conn.remove(id); engine.select([]) }}><Trash2 size={16} /></button>
          <button className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Menos' : 'Ajustar'}</button></>}
      </header>
      {sheet && conn.system.bars(sheet.type, sheet.data).map(b => <div key={b.label} className="bar"><i style={{ width: `${Math.max(0, Math.min(100, b.value / b.max * 100))}%`, background: b.color }} /><span>{b.label} {b.value} de {b.max}</span></div>)}
      {own && <div className="chips">{Object.entries(STATUS).map(([s, c]) => <button key={s} aria-pressed={t.status.includes(s)} style={{ '--c': c } as any} onClick={() => set({ status: t.status.includes(s) ? t.status.filter(x => x !== s) : [...t.status, s] })}>{s}</button>)}</div>}
      {gm && more && <div className="settings">
        <label>Nome<TextInput maxLength={80} value={t.name} onCommit={v => set({ name: v })} /></label>
        <div className="grid2">
          <label>Tamanho (células)<NumInput min={0.25} max={30} value={t.size} onCommit={v => set({ size: v })} /></label>
          <label>Visão (células)<NumInput min={0} max={500} value={t.vision} onCommit={v => set({ vision: v })} /></label>
          <label>Rotação (graus)<NumInput min={-360} max={360} value={t.rotation} onCommit={v => set({ rotation: v })} /></label>
          <label>Cor<input type="color" value={t.color} onChange={e => set({ color: e.target.value })} /></label>
        </div>
        <label>Ficha<select value={t.sheetId ?? ''} onChange={e => set({ sheetId: e.target.value || null })}><option value="">Nenhuma</option>{conn.list('sheet').map(s => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select></label>
        <ImagePick label="Imagem" onPick={img => set({ img })} />
        {conn.members.filter(m => m.role === 'jogador').map(m => <Check key={m.id} checked={t.owners.includes(m.id)} onChange={v => set({ owners: v ? [...t.owners, m.id] : t.owners.filter(o => o !== m.id) })}>{m.name} controla</Check>)}
      </div>}
    </section>)
}
