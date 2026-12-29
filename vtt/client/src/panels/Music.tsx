import { ChevronDown, ChevronUp, Pause, Play, Repeat, Repeat1, SkipBack, SkipForward, Trash2, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { musicPosition } from '../../../shared/music.ts'
import type { Track } from '../../../shared/types.ts'
import { useConn, type TableConn } from '../store.ts'
import { ImagePick } from './Lists.tsx'

const canControl = (c: TableConn) => c.gm || c.state.settings.playersMusic
const SOURCE = { youtube: 'YouTube', 'youtube-list': 'Playlist do YouTube', spotify: 'Spotify', audio: 'Arquivo' }

export function MusicPanel() {
  const conn = useConn()
  const m = conn.state.music
  const ctl = canControl(conn)
  const [url, setUrl] = useState('')
  return (
    <div className="panel">
      {ctl && <><form className="row" onSubmit={e => { e.preventDefault(); if (url.trim()) { conn.op({ op: 'music', action: 'add', url }); setUrl('') } }}>
        <input aria-label="Link da música" placeholder="Link do YouTube, Spotify ou .mp3" value={url} onChange={e => setUrl(e.target.value)} /><button className="primary">Adicionar</button></form>
        <div className="row"><ImagePick audio label="Enviar áudio" onPick={(u, title) => conn.op({ op: 'music', action: 'add', url: u, title })} />
          <span className="hint">No chat: /tocar link, /pausar, /pular</span></div></>}
      {!m.tracks.length && <p className="empty">{ctl ? 'A fila está vazia. Cole um link acima e todos escutam juntos.' : 'O mestre ainda não colocou música.'}</p>}
      <ol className="queue">{m.tracks.map(t => (
        <li key={t.id} className={t.id === m.currentId ? 'on' : ''}>
          <button className="card" disabled={!ctl} onClick={() => conn.op({ op: 'music', action: 'play', id: t.id })}><span><b>{t.title}</b><small>{SOURCE[t.provider]}, por {t.by}</small></span></button>
          {ctl && <button className="icon" aria-label={`Tirar ${t.title} da fila`} onClick={() => conn.op({ op: 'music', action: 'remove', id: t.id })}><Trash2 size={15} /></button>}
        </li>))}</ol>
    </div>)
}

/** O que cada provedor precisa oferecer para acompanhar a mesa. */
interface Player { sync(playing: boolean, position: number, force: boolean): void; volume(v: number): void; destroy(): void }
interface Hooks { ended(): void; problem(msg: string): void; blocked(b: boolean): void; ready(): void }

const scripts = new Map<string, Promise<any>>()
function loadApi(src: string, hook: string, pick: (arg: any) => any) {
  let p = scripts.get(src)
  if (!p) scripts.set(src, p = new Promise((ok, fail) => {
    ;(window as any)[hook] = (a: any) => ok(pick(a))
    const s = document.createElement('script')
    s.src = src; s.async = true
    s.onerror = () => { scripts.delete(src); s.remove(); fail(new Error('bloqueado')) }
    document.head.append(s)
  }))
  return p
}

async function youtube(el: HTMLElement, t: Track, h: Hooks, dead: () => boolean): Promise<Player | null> {
  const YT = await loadApi('https://www.youtube.com/iframe_api', 'onYouTubeIframeAPIReady', () => (window as any).YT)
  if (dead()) return null
  const list = t.provider === 'youtube-list'
  let ready = false, want = false, wait = 0
  const div = el.appendChild(document.createElement('div'))
  const p = new YT.Player(div, {
    width: '100%', height: '100%', videoId: list ? undefined : t.ref,
    playerVars: { playsinline: 1, rel: 0, origin: location.origin, ...(list && { listType: 'playlist', list: t.ref, loop: 1 }) },
    events: {
      onReady: () => { ready = true; h.ready() },
      onStateChange: (e: any) => { if (e.data === 1) h.blocked(false); if (e.data === 0 && !list) h.ended() },
      onError: (e: any) => h.problem([101, 150].includes(e.data) ? 'O dono deste vídeo não permite tocar fora do YouTube. Escolha outro.' : e.data === 100 ? 'Este vídeo foi removido ou é privado.' : 'O YouTube não conseguiu tocar este vídeo.'),
    },
  })
  return {
    sync(playing, position, force) {
      if (!ready) return
      want = playing
      const st = p.getPlayerState()
      if (!playing) { if (st === 1 || st === 3) p.pauseVideo(); return }
      if (force && st !== 1) {
        p.playVideo()
        clearTimeout(wait)
        wait = window.setTimeout(() => { if (want && ![1, 3].includes(p.getPlayerState?.())) h.blocked(true) }, 2500)
      }
      if (!list && (force || st === 1) && Math.abs(p.getCurrentTime() - position) > 2) p.seekTo(position, true)
    },
    volume(v) { if (ready) { p.unMute(); p.setVolume(v * 100) } },
    destroy() { clearTimeout(wait); p.destroy(); el.replaceChildren() },
  }
}
async function spotify(el: HTMLElement, t: Track, h: Hooks, dead: () => boolean): Promise<Player | null> {
  const Api = await loadApi('https://open.spotify.com/embed/iframe-api/v1', 'onSpotifyIframeApiReady', a => a)
  if (dead()) return null
  const div = el.appendChild(document.createElement('div'))
  let paused = true, pos = 0, ready = false, wait = 0, over = false
  const single = /^(track|episode)\//.test(t.ref)
  return new Promise(ok => Api.createController(div, { uri: `spotify:${t.ref.replace('/', ':')}`, width: '100%', height: 152 }, (c: any) => {
    c.addListener('ready', () => { ready = true; h.ready() })
    c.addListener('playback_update', ({ data }: any) => {
      paused = data.isPaused; pos = data.position / 1000
      if (!paused) h.blocked(false)
      if (single && !over && data.duration > 0 && data.position >= data.duration - 400) { over = true; h.ended() }
    })
    ok({
      sync(playing, position, force) {
        if (!ready) return
        if (!playing) { if (!paused) c.pause(); return }
        if (!force) return
        if (paused) { pos ? c.resume() : c.play(); clearTimeout(wait); wait = window.setTimeout(() => { if (paused) h.blocked(true) }, 4000) }
        if (single && Math.abs(pos - position) > 3) c.seek(Math.floor(position))
      },
      volume() { /* o Spotify não deixa o site mexer no volume */ },
      destroy() { clearTimeout(wait); c.destroy(); el.replaceChildren() },
    })
  }))
}
function audioFile(el: HTMLElement, t: Track, h: Hooks): Player {
  const a = new Audio(t.ref)
  a.controls = false
  el.append(a)
  a.onended = h.ended
  a.onerror = () => h.problem('Não consegui abrir este áudio. O link pode ter saído do ar.')
  a.onloadedmetadata = h.ready
  return {
    sync(playing, position, force) {
      if (!playing) return a.pause()
      if (a.readyState && Math.abs(a.currentTime - position) > 1.5 && position < (a.duration || Infinity)) a.currentTime = position
      if (force && a.paused) a.play().then(() => h.blocked(false), e => { if (e.name === 'NotAllowedError') h.blocked(true) })
    },
    volume(v) { a.volume = v },
    destroy() { a.onerror = null; a.pause(); a.removeAttribute('src'); el.replaceChildren() },
  }
}

/** Fica sempre montado: trocar de aba não interrompe a música. */
export function MusicDock({ open }: { open: boolean }) {
  const conn = useConn()
  const m = conn.state.music
  const track = m.tracks.find(t => t.id === m.currentId)
  const ctl = canControl(conn)
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const [expand, setExpand] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [problem, setProblem] = useState('')
  const [vol, setVol] = useState(() => Number(localStorage.getItem('mesa-volume') ?? 0.5))
  const volRef = useRef(vol)
  volRef.current = vol
  const sync = (force: boolean) => { const s = conn.state.music; player.current?.sync(s.playing, musicPosition(s, conn.now()), force) }

  useEffect(() => {
    setBlocked(false); setProblem('')
    if (!track) return
    let gone = false
    const el = host.current!
    const hooks: Hooks = {
      ended: () => { if (canControl(conn)) conn.op({ op: 'music', action: 'ended', id: track.id }) },
      problem: s => { if (!gone) setProblem(s) },
      blocked: b => { if (!gone) setBlocked(b) },
      ready: () => setTimeout(() => { if (!gone) { player.current?.volume(volRef.current); sync(true) } }),
    }
    const made = track.provider === 'audio' ? Promise.resolve(audioFile(el, track, hooks)) : (track.provider === 'spotify' ? spotify : youtube)(el, track, hooks, () => gone)
    made.then(p => { if (gone) p?.destroy(); else player.current = p }, () => hooks.problem(`Não consegui carregar o player do ${track.provider === 'spotify' ? 'Spotify' : 'YouTube'}. Um bloqueador de anúncios ou a rede pode estar impedindo.`))
    return () => { gone = true; player.current?.destroy(); player.current = null }
  }, [track?.id])
  useEffect(() => { sync(true) }, [m.playing, m.startedAt, m.position, m.currentId])
  useEffect(() => { const i = setInterval(() => sync(false), 5000); return () => clearInterval(i) }, [])
  useEffect(() => { player.current?.volume(vol); localStorage.setItem('mesa-volume', String(vol)) }, [vol])

  const act = (action: string, extra = {}) => conn.op({ op: 'music', action, ...extra })
  const show = !!track && (open || expand)
  return (
    <div className={`dock ${track ? '' : 'idle'}`}>
      <div className={`dock-player ${show && track?.provider !== 'audio' ? 'show' : ''} ${track?.provider ?? ''}`} ref={host} />
      {track && <>
        {blocked && <button className="primary wide" onClick={() => { setBlocked(false); sync(true) }}><Play size={15} />Ouvir com a mesa</button>}
        {problem && <p className="error">{problem}</p>}
        {show && track.provider === 'spotify' && <p className="hint">Entre na sua conta do Spotify neste navegador. Sem ela, toca só uma prévia.</p>}
        <div className="dock-bar">
          <span className="now" title={track.title}><b>{track.title}</b></span>
          {ctl && <>
            <button className="icon" aria-label="Faixa anterior" onClick={() => act('prev')}><SkipBack size={16} /></button>
            <button className="icon" aria-label={m.playing ? 'Pausar para todos' : 'Tocar para todos'} onClick={() => act(m.playing ? 'pause' : 'play')}>{m.playing ? <Pause size={18} /> : <Play size={18} />}</button>
            <button className="icon" aria-label="Próxima faixa" onClick={() => act('next')}><SkipForward size={16} /></button>
            <button className="icon" aria-pressed={m.loop !== 'off'} aria-label={{ off: 'Sem repetição', all: 'Repetindo a fila', one: 'Repetindo a faixa' }[m.loop]} title={{ off: 'Sem repetição', all: 'Repetindo a fila', one: 'Repetindo a faixa' }[m.loop]} onClick={() => act('loop', { loop: { off: 'all', all: 'one', one: 'off' }[m.loop] })}>{m.loop === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}</button></>}
          {!open && track.provider !== 'audio' && <button className="icon" aria-label={expand ? 'Recolher o player' : 'Mostrar o player'} onClick={() => setExpand(!expand)}>{expand ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>}
        </div>
        {track.provider !== 'spotify' && <label className="volume">{vol ? <Volume2 size={15} /> : <VolumeX size={15} />}<input type="range" min={0} max={1} step={0.02} value={vol} aria-label="Seu volume" onChange={e => setVol(Number(e.target.value))} /></label>}
      </>}
    </div>)
}
