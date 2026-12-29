import { BookOpen, Circle, CloudFog, Copy, DoorOpen, Eraser, Eye, EyeOff, Fence, FolderOpen, Map as MapIcon, Maximize, MessageSquare, MousePointer2, Music, PanelRight, Pencil, Radio, RectangleHorizontal, Ruler, ScrollText, Settings, Slash, Swords, Trash2, Type, Users, UserRound, Minus, Plus, Clapperboard, Flag, Sun, ChevronLeft, Activity } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType, type DragEvent } from 'react'
import { snapCenter } from '../../shared/geometry.ts'
import { go, uploadFile } from './api.ts'
import { Atmosphere, NO_AMBIENCE } from './Atmosphere.tsx'
import { blankToken } from './defaults.ts'
import { importMap } from './import.ts'
import { MapEngine, STATUS, type Tool } from './map.ts'
import { Chat } from './panels/Chat.tsx'
import { Conflict } from './panels/Conflict.tsx'
import { Director } from './panels/Director.tsx'
import { ImagePick, Journals, JournalView, Library, Scenes, Sheets } from './panels/Lists.tsx'
import { MusicDock, MusicPanel } from './panels/Music.tsx'
import { TableSettings } from './panels/TableSettings.tsx'
import { CueLayer } from './stage/Cues.tsx'
import { Hotbar, Players, VoiceCaption } from './stage/Hero.tsx'
import { RollStage } from './stage/Test.tsx'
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

type Tab = 'chat' | 'direcao' | 'fichas' | 'conflito' | 'cenas' | 'musica' | 'diario' | 'arquivos' | 'mesa'
type Icon = ComponentType<{ size?: number }>
const TABS: { id: Tab; label: string; icon: Icon; gm?: boolean }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare }, { id: 'direcao', label: 'Direção', icon: Clapperboard, gm: true }, { id: 'fichas', label: 'Fichas', icon: Users }, { id: 'conflito', label: 'Conflito', icon: Swords },
  { id: 'cenas', label: 'Cenas', icon: MapIcon, gm: true }, { id: 'musica', label: 'Música', icon: Music }, { id: 'diario', label: 'Diário', icon: BookOpen },
  { id: 'arquivos', label: 'Arquivos', icon: FolderOpen, gm: true }, { id: 'mesa', label: 'Mesa', icon: Settings },
]
/** Camadas à esquerda; as ferramentas da camada em uso ficam na segunda coluna. */
const LAYERS: { label: string; icon: Icon; gm?: boolean; items: { id: Tool; label: string; icon: Icon; gm?: boolean }[] }[] = [
  { label: 'Peças', icon: UserRound, items: [{ id: 'select', label: 'Selecionar', icon: MousePointer2 }, { id: 'ruler', label: 'Régua', icon: Ruler }, { id: 'ping', label: 'Apontar', icon: Radio }, { id: 'spawn', label: 'Chegada do grupo', icon: Flag, gm: true }] },
  { label: 'Desenho', icon: Pencil, items: [{ id: 'free', label: 'Traço livre', icon: Pencil }, { id: 'line', label: 'Linha', icon: Slash }, { id: 'rect', label: 'Retângulo', icon: RectangleHorizontal }, { id: 'circle', label: 'Círculo', icon: Circle }, { id: 'text', label: 'Texto', icon: Type }, { id: 'erase', label: 'Apagar', icon: Eraser }] },
  { label: 'Paredes', icon: Fence, gm: true, items: [{ id: 'wall', label: 'Parede', icon: Fence }, { id: 'door', label: 'Porta', icon: DoorOpen }, { id: 'erase', label: 'Apagar', icon: Eraser }] },
  { label: 'Névoa', icon: CloudFog, gm: true, items: [{ id: 'reveal', label: 'Revelar área', icon: Eye }, { id: 'hide', label: 'Cobrir área', icon: EyeOff }] },
]
const INK = ['#f08a4b', '#e5484d', '#f2c94c', '#5fb27a', '#5b9bd5', '#ffffff', '#1b1c1e']
interface Win { id: string; kind: 'sheet' | 'journal' }

function Board() {
  const conn = useConn()
  const { gm, state } = conn
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<MapEngine>(null!)
  const [tab, setTab] = useState<Tab>('chat')
  const [side, showSide] = useState(() => innerWidth > 760 && localStorage.getItem('mesa-painel') !== 'fechado')
  const setSide = (on: boolean) => { showSide(on); localStorage.setItem('mesa-painel', on ? 'aberto' : 'fechado') }
  const [tool, setTool] = useState<Tool>('select')
  const [group, setGroup] = useState(0)
  const [roll, setRoll] = useState<string | null>(null)
  const [sfx, setSfx] = useState(() => Number(localStorage.getItem('mesa-sons') ?? 0.6))
  const [color, setColor] = useState(INK[0])
  const [selection, setSelection] = useState<string[]>([])
  const [wins, setWins] = useState<Win[]>([])
  const [viewId, setViewId] = useState<string | null>(null)
  const [files, setFiles] = useState(0)
  const [seen, setSeen] = useState(conn.messages.length)
  const sceneId = gm && conn.get('scene', viewId) ? viewId : state.activeSceneId
  const open = (kind: Win['kind']) => (id: string) => setWins(w => (w.some(x => x.id === id) ? w : [...w, { id, kind }]))
  const pickTool = (id: Tool) => { setGroup(LAYERS.findIndex(t => t.items.some(i => i.id === id))); setTool(id) }
  const close = (id: string) => setWins(w => w.filter(x => x.id !== id))

  useEffect(() => {
    const e = (engine.current = new MapEngine(canvas.current!, conn))
    e.onSelect = () => setSelection([...e.selection])
    e.onOpen = open('sheet')
    e.onSpawn = () => pickTool('select')
    return () => e.destroy()
  }, [])
  useEffect(() => { engine.current.sceneId = sceneId; engine.current.select([]) }, [sceneId])
  useEffect(() => { engine.current.tool = tool; engine.current.color = color; canvas.current!.style.cursor = tool === 'select' ? '' : 'crosshair' }, [tool, color])
  useEffect(() => conn.voice.setVolume(sfx), [sfx])
  useEffect(() => { document.title = state.name; return () => { document.title = 'Mesa' } }, [state.name])
  useEffect(() => { if (conn.shown) open('journal')(conn.shown.id) }, [conn.shown?.key])
  const chatOpen = side && tab === 'chat'
  useEffect(() => { if (chatOpen) setSeen(conn.messages.length) }, [chatOpen, conn.messages.length])
  // Rolagens ao vivo vão para o centro da tela; mensagens de voz tocam ao chegar
  useEffect(() => {
    const m = conn.fresh
    if (!m) return
    if (m.roll) setRoll(m.id)
    if (m.audio) { const a = new Audio(m.audio.url); a.volume = sfx; a.play().catch(() => conn.notify('Chegou uma transmissão. Abra o chat para ouvir.')) }
  }, [conn.fresh])
  useEffect(() => { if (conn.cue?.kind === 'speech' || conn.cue?.kind === 'title') setRoll(null) }, [conn.cue?.key])
  const rolled = conn.messages.find(m => m.id === roll)
  const settled = !!rolled?.roll && (rolled.roll.mode === 'numeric' || !!rolled.roll.kept?.length)
  useEffect(() => {
    if (!rolled || (!settled && rolled.uid === conn.me.id)) return
    const t = setTimeout(() => setRoll(null), settled ? 5500 : 15_000)
    return () => clearTimeout(t)
  }, [roll, settled, rolled?.roll?.kept?.join()])
  useEffect(() => { // V segura o rádio
    if (!gm) return
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
    const down = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'v' && !e.repeat && !e.ctrlKey && !e.metaKey && !typing()) void conn.voice.hold(true) }
    const up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'v') void conn.voice.hold(false) }
    const off = () => void conn.voice.hold(false)
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', off)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', off) }
  }, [])
  const mySheets = conn.list('sheet').filter(s => s.data.owners.includes(conn.me.id))
  const picked = conn.get('sheet', conn.get('token', selection[0])?.data.sheetId)
  // A barra usa a ficha da peça selecionada; sem seleção, a do próprio personagem
  const hero = picked && conn.ownsSheet(picked.data) ? picked : mySheets.find(s => conn.list('token').some(t => t.data.sheetId === s.id)) ?? mySheets[0]
  const quiet = !state.combat.active && !state.clocks.length
  const createSheet = async () => {
    const type = conn.system.sheetTypes.find(t => !t.gmOnly)!
    const id = await conn.create('sheet', { type: type.id, name: conn.me.name, img: null, owners: [conn.me.id], shared: false, data: conn.system.newSheet(type.id) })
    open('sheet')(id); place({ sheetId: id, name: conn.me.name })
  }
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
    const files = [...e.dataTransfer.files]
    if (gm && files.length) setDropped({ files, at })
  }
  const dropAs = async (map: boolean) => {
    if (!dropped) return
    const { files, at } = dropped
    setDropped(null)
    if (map) {
      let last = ''
      for (const f of files) try { last = await conn.create('scene', { ...await importMap(conn.id, f), order: Date.now() / 1000 }) } catch (err) { conn.notify((err as Error).message) }
      if (last) { setViewId(last); pickTool('spawn') }
    } else for (const f of files) try { const a = await uploadFile(conn.id, f); setFiles(n => n + 1); if (a.mime.startsWith('image')) place({ img: `/uploads/${a.id}`, name: f.name.replace(/\.\w+$/, '') }, at) } catch (err) { conn.notify((err as Error).message) }
  }
  const [dropped, setDropped] = useState<{ files: File[]; at: { x: number; y: number } } | null>(null)
  const scene = conn.get('scene', sceneId)?.data
  const drawing = LAYERS[group].label === 'Desenho'
  const scenes = gm ? conn.list('scene').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0)) : []
  const unread = conn.messages.length - seen
  const turn = state.combat.active ? state.combat.entries[state.combat.turn] : undefined
  return (
    <div className={`board ${side ? '' : 'wide'} ${gm ? 'is-gm' : 'is-player'}`}>
      <div className="stage" onDragOver={e => e.preventDefault()} onDrop={drop}>
        <canvas ref={canvas} tabIndex={0} aria-label={`Mapa: ${scene?.name ?? ''}. Setas movem a peça selecionada, mais e menos aproximam, zero enquadra.`} />
        <nav className="topbar" aria-label="Cenas">
          <button className="icon" aria-label="Voltar às mesas" title="Voltar às mesas" onClick={() => go('/')}><ChevronLeft size={18} /></button>
          {gm ? scenes.map(d => <button key={d.id} className={`scene-tab ${d.id === state.activeSceneId ? 'live' : ''}`} aria-pressed={d.id === sceneId} title={d.id === state.activeSceneId ? 'Cena ativa' : 'Ver cena'} onClick={() => setViewId(d.id)}>{d.data.name}</button>) : <span>{scene?.name}</span>}
          {gm && sceneId !== state.activeSceneId && <button className="primary" onClick={() => conn.op({ op: 'travel', id: sceneId, bring: true })}>Ativar</button>}
        </nav>
        {turn && <div className="turn" role="status">Rodada {state.combat.round}: <b>{turn.name}</b></div>}
        <div className="tools">
          <div role="toolbar" aria-label="Camadas">{LAYERS.map((t, i) => (gm || !t.gm) && <button key={t.label} className="icon" aria-pressed={group === i} aria-label={t.label} data-tip={t.label} onClick={() => { setGroup(i); setTool(t.items[0].id) }}><t.icon size={19} /></button>)}</div>
          <div role="toolbar" aria-label={LAYERS[group].label}>
            {LAYERS[group].items.map(t => (gm || !t.gm) && <button key={t.id} className="icon" aria-pressed={tool === t.id} aria-label={t.label} data-tip={t.label} onClick={() => setTool(t.id)}><t.icon size={18} /></button>)}
            {drawing && INK.map(c => <button key={c} className="swatch" aria-label={`Cor ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}
            {LAYERS[group].label === 'Névoa' && <><button className="icon" aria-label="Cobrir tudo" data-tip="Cobrir tudo" onClick={() => conn.update(sceneId!, { fog: { enabled: true, shapes: [] } })}><CloudFog size={18} /></button><button className="icon" aria-label="Tirar a névoa" data-tip="Tirar a névoa" onClick={() => conn.update(sceneId!, { fog: { enabled: false, shapes: [] } })}><Sun size={18} /></button></>}
          </div>
        </div>
        {tool === 'spawn' && <p className="lost">Clique no ponto de chegada do grupo</p>}
        {scene && <Atmosphere a={{ ...NO_AMBIENCE, ...scene.ambience }} volume={sfx} />}
        <VoiceCaption />
        <CueLayer engine={engine.current} volume={sfx} />
        {rolled && <RollStage key={rolled.id} m={rolled} close={() => setRoll(null)} />}
        <Players />
        <Hotbar sheet={hero} open={open('sheet')} create={() => void createSheet()} ask={conn.asks[0]} done={() => { conn.asks = conn.asks.slice(1); conn.touch() }} />
        {dropped && <div className="choice" role="dialog" aria-label="O que fazer com o arquivo"><p>{dropped.files.length > 1 ? `${dropped.files.length} arquivos` : dropped.files[0].name}</p><button className="primary" onClick={() => void dropAs(true)}>Criar cena com este mapa</button><button onClick={() => void dropAs(false)}>Usar como peça</button><button className="link" onClick={() => setDropped(null)}>Cancelar</button></div>}
        <div className="zoom"><button className="icon" aria-label="Aproximar" onClick={() => engine.current.zoom(1.25)}><Plus size={17} /></button><button className="icon" aria-label="Afastar" onClick={() => engine.current.zoom(0.8)}><Minus size={17} /></button><button className="icon" aria-label="Enquadrar o mapa" onClick={() => engine.current.fit()}><Maximize size={16} /></button></div>
        {engine.current?.sceneId && engine.current.blind() && <p className="blind">Sem visão nesta cena</p>}
        {selection.length === 1 && <TokenHud key={selection[0]} id={selection[0]} open={open('sheet')} engine={engine.current} />}
        {conn.status === 'lost' && <p className="lost" role="alert">Conexão perdida. Reconectando…</p>}
        {toast && <p className="toast" role="alert">{toast}</p>}
      </div>
      <aside className="side" aria-label="Painéis">
        <nav>{TABS.filter(t => gm || (!t.gm && !(t.id === 'conflito' && quiet) && !(t.id === 'musica' && !state.settings.playersMusic))).map(t => <button key={t.id} data-tab={t.id} aria-pressed={side && tab === t.id} aria-label={t.label} title={t.label} onClick={() => { setSide(!(side && tab === t.id)); setTab(t.id) }}>
          <t.icon size={19} /><span>{t.label}</span>{t.id === 'chat' && unread > 0 && <em aria-label={`${unread} mensagens novas`}>{unread > 99 ? '99+' : unread}</em>}</button>)}
          <button className="toggle" aria-label={side ? 'Recolher painel' : 'Abrir painel'} onClick={() => setSide(!side)}><PanelRight size={19} /></button></nav>
        <div className="side-body">
          <h2>{TABS.find(t => t.id === tab)!.label}</h2>
          {tab === 'chat' && <Chat />}
          {tab === 'direcao' && <Director sceneId={sceneId} engine={engine.current} />}
          {tab === 'fichas' && <Sheets open={open('sheet')} place={place} />}
          {tab === 'conflito' && <Conflict selection={selection} />}
          {tab === 'cenas' && <Scenes viewing={sceneId} view={setViewId} markSpawn={() => pickTool('spawn')} />}
          {tab === 'musica' && <MusicPanel />}
          {tab === 'diario' && <Journals open={open('journal')} />}
          {tab === 'arquivos' && <Library place={place} version={files} />}
          {tab === 'mesa' && <TableSettings sfx={sfx} setSfx={v => { setSfx(v); localStorage.setItem('mesa-sons', String(v)) }} />}
          <MusicDock open={tab === 'musica'} />
        </div>
      </aside>
      {wins.map((w, i) => {
        const title = w.kind === 'sheet' ? conn.get('sheet', w.id)?.data.name : conn.get('journal', w.id)?.data.title
        return <FloatingWindow key={w.id} index={i} title={title ?? 'Indisponível'} width={w.kind === 'sheet' ? 720 : 460} onClose={() => close(w.id)}>
          {w.kind === 'sheet' ? <SheetView id={w.id} /> : <JournalView id={w.id} close={() => close(w.id)} />}</FloatingWindow>
      })}
    </div>)
}

/** Controles em volta da peça selecionada. */
function TokenHud({ id, open, engine }: { id: string; open: (id: string) => void; engine: MapEngine }) {
  const conn = useConn()
  const box = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<'estado' | 'ajustes' | null>(null)
  const t = conn.get('token', id)?.data
  useEffect(() => {
    const f = () => {
      const p = engine.screenOf(id), el = box.current
      if (!el) return
      el.style.visibility = p ? '' : 'hidden'
      if (p) { el.style.transform = `translate(${p.x}px, ${p.y}px)`; el.style.setProperty('--r', `${Math.max(26, p.r)}px`) }
    }
    engine.onFrame = f; f()
    return () => { engine.onFrame = () => {} }
  }, [engine, id])
  if (!t || (!conn.ownsToken(t) && !conn.gm)) return null
  const { gm } = conn, sheet = conn.get('sheet', t.sheetId)?.data
  const set = (p: Record<string, unknown>) => conn.update(id, p)
  return <>
    <div className="hud" ref={box} role="group" aria-label={`Peça ${t.name}`}>
      <div className="hud-l">
        {sheet && <button className="icon" aria-label="Abrir ficha" title="Abrir ficha" onClick={() => open(t.sheetId!)}><ScrollText size={17} /></button>}
        {gm && <button className="icon" aria-pressed={t.hidden} aria-label={t.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} title={t.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} onClick={() => set({ hidden: !t.hidden })}>{t.hidden ? <EyeOff size={17} /> : <Eye size={17} />}</button>}
        {gm && <button className="icon" aria-label="Ajustar peça" title="Ajustar peça" onClick={() => setView('ajustes')}><Settings size={17} /></button>}
      </div>
      <div className="hud-r">
        <button className="icon" aria-pressed={view === 'estado'} aria-label="Estados" title="Estados" onClick={() => setView(view === 'estado' ? null : 'estado')}><Activity size={17} /></button>
        {gm && <><button className="icon" aria-label="Duplicar" title="Duplicar" onClick={() => engine.duplicate()}><Copy size={16} /></button>
          <button className="icon" aria-label="Apagar peça" title="Apagar peça" onClick={() => { conn.remove(id); engine.select([]) }}><Trash2 size={16} /></button></>}
      </div>
      {view === 'estado' && <div className="chips">{Object.entries(STATUS).map(([s, c]) => <button key={s} aria-pressed={t.status.includes(s)} style={{ '--c': c } as any} onClick={() => set({ status: t.status.includes(s) ? t.status.filter(x => x !== s) : [...t.status, s] })}>{s}</button>)}</div>}
    </div>
    {gm && view === 'ajustes' && <FloatingWindow title={t.name} width={340} onClose={() => setView(null)}><div className="settings">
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
    </div></FloatingWindow>}
  </>
}
