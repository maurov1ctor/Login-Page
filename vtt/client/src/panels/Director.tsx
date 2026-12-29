import { Crosshair, Mic, Play, Radio, Send, Square, Trash2, Vibrate } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { traitLabel } from '../../../shared/systems/index.ts'
import type { Ambience } from '../../../shared/types.ts'
import { api, uploadFile, type Asset } from '../api.ts'
import { NO_AMBIENCE, TINTS, WEATHER } from '../Atmosphere.tsx'
import { SOUNDS, VOICE_FX } from '../fx.ts'
import type { MapEngine } from '../map.ts'
import { TraitPicker } from '../stage/Test.tsx'
import { useConn } from '../store.ts'
import { Check } from '../ui.tsx'

const PARTS = { voz: 'Voz', clima: 'Clima', tela: 'Tela', teste: 'Teste' }
export function Director({ sceneId, engine }: { sceneId: string | null; engine: MapEngine }) {
  const [part, setPart] = useState<keyof typeof PARTS>('voz')
  return (
    <div className="panel director">
      <div className="segments">{Object.entries(PARTS).map(([k, n]) => <button key={k} aria-pressed={part === k} onClick={() => setPart(k as any)}>{n}</button>)}</div>
      {part === 'voz' && <VoiceDesk />}
      {part === 'clima' && <WeatherDesk sceneId={sceneId} />}
      {part === 'tela' && <ScreenDesk sceneId={sceneId} engine={engine} />}
      {part === 'teste' && <AskDesk />}
    </div>)
}

function VoiceDesk() {
  const conn = useConn()
  const v = conn.voice
  const stop = useRef<(() => Promise<File>) | null>(null)
  const [tape, setTape] = useState<{ file: File; url: string; fx: string } | null>(null)
  const [who, setWho] = useState('')
  const [busy, setBusy] = useState(false)
  const [secs, setSecs] = useState(0)
  useEffect(() => { if (!v.recording) return setSecs(0); const i = setInterval(() => setSecs(s => { if (s >= 119) void finish(); return s + 1 }), 1000); return () => clearInterval(i) }, [v.recording])
  useEffect(() => () => { if (stop.current) void stop.current() }, [])
  const finish = async () => { const f = stop.current; stop.current = null; if (!f) return; const fx = v.fx, file = await f(); setTape({ file, url: URL.createObjectURL(file), fx }) }
  const record = async () => { if (stop.current) return finish(); try { setTape(null); stop.current = await v.record() } catch (e) { conn.notify((e as Error).message) } }
  const send = async () => {
    if (!tape) return
    setBusy(true)
    try { const a = await uploadFile(conn.id, tape.file); conn.op({ op: 'voiceNote', url: `/uploads/${a.id}`, fx: tape.fx, as: who || VOICE_FX[tape.fx].name }); setTape(null) } catch (e) { conn.notify((e as Error).message) }
    setBusy(false)
  }
  const interference = v.fx === 'radio'
  return <>
    <div className="fx-grid" role="radiogroup" aria-label="Efeito da voz">{Object.entries(VOICE_FX).filter(([k]) => k !== 'limpa').map(([k, f]) => <button key={k} role="radio" aria-checked={v.fx === k} disabled={v.recording} onClick={() => v.set({ fx: k })}><b>{f.name}</b><small>{f.hint}</small></button>)}</div>
    <label>{interference ? 'Interferência' : 'Força do efeito'}<input type="range" min={0} max={1} step={0.05} value={v.amount} disabled={v.recording} onChange={e => v.set({ amount: Number(e.target.value) })} /></label>
    <Check checked={v.monitor} onChange={on => void v.setMonitor(on)}>Ouvir a mim mesmo (use fone)</Check>
    <h3>Ao vivo</h3>
    <button className={`primary big talk ${v.holding ? 'on' : ''}`} disabled={v.recording} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); void v.hold(true) }} onPointerUp={() => void v.hold(false)} onPointerCancel={() => void v.hold(false)} onContextMenu={e => e.preventDefault()}
      onKeyDown={e => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); void v.hold(true) } }} onKeyUp={e => { if (e.key === ' ') { e.preventDefault(); void v.hold(false) } }}>
      <Radio size={20} />{v.holding ? 'No ar' : 'Segure para falar'}</button>
    <Check checked={v.always} onChange={always => v.set({ always })}>Deixar o efeito sempre ligado</Check>
    <p className="hint">Segurar a tecla V também funciona. Escuta quem entrou na voz da mesa. Se vocês conversam por outro aplicativo, fique mudo lá enquanto transmite aqui.</p>
    <h3>Deixar uma mensagem</h3>
    <button onClick={() => void record()}>{v.recording ? <><Square size={16} />Parar ({secs}s)</> : <><Mic size={16} />Gravar com o efeito</>}</button>
    {tape && <div className="tape"><audio controls src={tape.url} />
      <label>Assinar como<input value={who} maxLength={60} placeholder="Frequência desconhecida" onChange={e => setWho(e.target.value)} /></label>
      <div className="row"><button className="primary" disabled={busy} onClick={send}><Send size={15} />{busy ? 'Enviando…' : 'Tocar para todos'}</button><button onClick={() => setTape(null)}><Trash2 size={15} />Descartar</button></div></div>}
    {!tape && <p className="hint">Toca na hora para todos e fica no chat para ouvir de novo.</p>}
  </>
}

function WeatherDesk({ sceneId }: { sceneId: string | null }) {
  const conn = useConn()
  const s = conn.get('scene', sceneId)?.data
  const [files, setFiles] = useState<Asset[]>([])
  useEffect(() => { api<{ assets: Asset[] }>('GET', `/tables/${conn.id}/assets`).then(r => setFiles(r.assets.filter(a => a.mime.startsWith('audio') && !a.name.startsWith('Transmissão'))), () => {}) }, [])
  if (!s) return null
  const a = { ...NO_AMBIENCE, ...s.ambience }
  const set = (p: Partial<Ambience>) => conn.update(sceneId!, { ambience: { ...a, ...p } })
  const play = (sound: string) => conn.op({ op: 'cue', kind: 'sfx', sound })
  return <>
    <h3>Clima em {s.name}</h3>
    <div className="pills">{Object.entries(WEATHER).map(([k, n]) => <button key={k} aria-pressed={a.effect === k} onClick={() => set({ effect: k })}>{n}</button>)}</div>
    <h3>Luz</h3>
    <div className="pills">{Object.entries(TINTS).map(([k, t]) => <button key={k} aria-pressed={a.tint === k} onClick={() => set({ tint: k })}><i style={{ background: t.css || '#fff6d8' }} />{t.name}</button>)}</div>
    <label>Intensidade<input type="range" min={0} max={1} step={0.1} value={a.intensity} onChange={e => set({ intensity: Number(e.target.value) })} /></label>
    <Check checked={a.sound} onChange={sound => set({ sound })}>Som do clima</Check>
    <h3>Sons para todos</h3>
    <div className="pads">{Object.entries(SOUNDS).map(([k, n]) => <button key={k} onClick={() => play(k)}>{n}</button>)}{files.map(f => <button key={f.id} title={f.name} onClick={() => play(`/uploads/${f.id}`)}>{f.name.replace(/\.\w+$/, '')}</button>)}</div>
    <p className="hint">Áudios enviados em Arquivos também aparecem aqui.</p>
  </>
}

function ScreenDesk({ sceneId, engine }: { sceneId: string | null; engine: MapEngine }) {
  const conn = useConn()
  const [title, setTitle] = useState(''), [sub, setSub] = useState('')
  const [npc, setNpc] = useState(''), [line, setLine] = useState(''), [cur, setCur] = useState(conn.state.curtain.text)
  const sheets = conn.list('sheet').filter(s => !s.data.owners.length)
  const sheet = sheets.find(s => s.data.name === npc)?.data
  return <>
    <form onSubmit={e => { e.preventDefault(); if (line.trim()) { conn.op({ op: 'cue', kind: 'speech', name: npc, text: line, img: sheet?.img ?? null }); setLine('') } }}>
      <h3>Fala de personagem</h3>
      <input aria-label="Quem fala" list="npcs" placeholder="Quem fala" value={npc} maxLength={60} onChange={e => setNpc(e.target.value)} /><datalist id="npcs">{sheets.map(s => <option key={s.id} value={s.data.name} />)}</datalist>
      <textarea aria-label="O que diz" placeholder="O que diz" rows={2} maxLength={400} value={line} onChange={e => setLine(e.target.value)} />
      <button className="primary" disabled={!line.trim()}>Mostrar fala</button></form>
    <form onSubmit={e => { e.preventDefault(); if (title.trim()) conn.op({ op: 'cue', kind: 'title', text: title, name: sub }) }}>
      <h3>Título na tela</h3>
      <input aria-label="Título" placeholder="A última estação" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} />
      <input aria-label="Linha de baixo" placeholder="Três dias depois" value={sub} maxLength={60} onChange={e => setSub(e.target.value)} />
      <button className="primary" disabled={!title.trim()}><Play size={15} />Mostrar título</button></form>
    <h3>Câmera</h3>
    <div className="row"><button onClick={() => conn.op({ op: 'cue', kind: 'focus', sceneId, ...engine.center() })}><Crosshair size={16} />Trazer todos para cá</button><button onClick={() => conn.op({ op: 'cue', kind: 'shake' })}><Vibrate size={16} />Tremer a tela</button></div>
    <h3>Cortina</h3>
    <p className="hint">Cobre a tela dos jogadores enquanto você prepara a cena.</p>
    <input aria-label="Texto da cortina" placeholder="A cena já vai começar." value={cur} maxLength={200} onChange={e => setCur(e.target.value)} />
    <button onClick={() => conn.patchState({ curtain: { on: !conn.state.curtain.on, text: cur } })}>{conn.state.curtain.on ? 'Abrir a cortina' : 'Fechar a cortina'}</button>
  </>
}

function AskDesk() {
  const conn = useConn()
  const [traits, setTraits] = useState<string[]>([])
  const [label, setLabel] = useState(''), [note, setNote] = useState('')
  const [to, setTo] = useState<string[]>([])
  const players = conn.members.filter(m => m.role === 'jogador' && m.online)
  const name = traitLabel(conn.system, traits) || label
  return <>
    <h3>Quem testa</h3>
    <div className="pills"><button aria-pressed={!to.length} onClick={() => setTo([])}>Todos</button>{players.map(p => <button key={p.id} aria-pressed={to.includes(p.id)} onClick={() => setTo(to.includes(p.id) ? to.filter(x => x !== p.id) : [...to, p.id])}>{p.name}</button>)}</div>
    {conn.system.traits ? <TraitPicker value={traits} onChange={setTraits} /> : <label>Teste de<input value={label} maxLength={120} onChange={e => setLabel(e.target.value)} /></label>}
    <label>O que está em jogo<input value={note} maxLength={200} placeholder="Atravessar a passarela sem cair" onChange={e => setNote(e.target.value)} /></label>
    <button className="primary big" disabled={!name || !players.length} onClick={() => { conn.op({ op: 'ask', to, label: name, traits, note }); setNote('') }}>{players.length ? `Pedir ${name || 'teste'}` : 'Nenhum jogador conectado'}</button>
    <p className="hint">O pedido aparece pronto na tela do jogador: ele só toca em Rolar.</p>
  </>
}
