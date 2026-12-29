import { Dices, Headphones, Mic, MicOff, PhoneOff, ScrollText, Volume2 } from 'lucide-react'
import { useState } from 'react'
import { CONHECIMENTOS, INSTINTOS, PRATICAS } from '../../../shared/systems/assimilacao.ts'
import type { Ask, Doc, Sheet } from '../../../shared/types.ts'
import { VOICE_FX } from '../fx.ts'
import { ImagePick } from '../panels/Lists.tsx'
import { useConn } from '../store.ts'
import { QuickTest } from './Test.tsx'

/** Quem está na voz e os botões essenciais. */
export function VoiceBar() {
  const conn = useConn()
  const v = conn.voice
  const [busy, setBusy] = useState(false)
  const join = async (listen: boolean) => { setBusy(true); try { await v.join(listen) } catch (e) { conn.notify((e as Error).message) } setBusy(false) }
  const people = [...new Map(v.peers.map(p => [p.uid, p])).values()]
  return (
    <div className="voicebar">
      {people.map(p => <span key={p.uid} className={`voice-face ${v.speaking.has(p.uid) ? 'talking' : ''}`} title={`${p.name}${p.muted ? ', mudo' : ''}`}>{p.name[0]}{p.muted && <MicOff size={11} />}</span>)}
      {!v.on ? <><button disabled={busy} onClick={() => join(false)}><Mic size={17} />Entrar na voz</button><button className="icon" disabled={busy} data-tip="Só ouvir" aria-label="Entrar só para ouvir" onClick={() => join(true)}><Headphones size={17} /></button></>
        : <>
          {!v.listenOnly && <button className="icon" aria-pressed={!v.muted} data-tip={v.muted ? 'Ligar microfone' : 'Desligar microfone'} aria-label={v.muted ? 'Ligar microfone' : 'Desligar microfone'} onClick={() => v.set({ muted: !v.muted })}>{v.muted ? <MicOff size={18} /> : <Mic size={18} />}</button>}
          <label className="mini-range" data-tip="Volume das vozes"><Volume2 size={15} /><input type="range" aria-label="Volume das vozes" min={0} max={1} step={0.05} value={v.volume} onChange={e => v.setVolume(Number(e.target.value))} /></label>
          <button className="icon" data-tip="Sair da voz" aria-label="Sair da voz" onClick={() => v.leave()}><PhoneOff size={17} /></button></>}
    </div>)
}
/** Avisa quando chega uma voz com efeito, sem entregar de quem é. */
export function VoiceCaption() {
  const conn = useConn()
  const p = conn.voice.peers.find(p => !p.muted && p.fx !== 'limpa')
  const cap = p && VOICE_FX[p.fx]?.caption
  return cap ? <div className={`voice-caption ${p.fx}`} role="status"><i aria-hidden>{Array.from({ length: 9 }, (_, i) => <b key={i} style={{ animationDelay: `${i * -0.13}s` }} />)}</i>{cap}</div> : null
}

export function HeroBar({ sheet, open, create, ask, done }: { sheet?: Doc<Sheet>; open: (id: string) => void; create: () => void; ask?: Ask; done: () => void }) {
  const conn = useConn()
  const [rolling, setRolling] = useState(false)
  return <div className="hero-wrap">
    {sheet && ask && <QuickTest key={ask.id} sheet={sheet} preset={ask} close={done} />}
    {sheet && !ask && rolling && <QuickTest sheet={sheet} close={() => setRolling(false)} />}
    <div className="herobar">
      {sheet ? <>
        <button className="hero-id" onClick={() => open(sheet.id)} aria-label={`Abrir a ficha de ${sheet.data.name}`}>
          {sheet.data.img ? <img src={sheet.data.img} alt="" /> : <span className="avatar">{sheet.data.name[0]}</span>}
          <span><b>{sheet.data.name}</b>{conn.system.bars(sheet.data.type, sheet.data.data).slice(0, 1).map(b => <span key={b.label} className="bar"><i style={{ width: `${Math.max(0, b.value / b.max * 100)}%`, background: b.color }} /><span>{b.label} {b.value}/{b.max}</span></span>)}</span>
        </button>
        <button className="icon" data-tip="Ficha" aria-label="Ficha" onClick={() => open(sheet.id)}><ScrollText size={20} /></button>
        <button className="primary big" aria-expanded={rolling} onClick={() => setRolling(!rolling)}><Dices size={20} />Rolar</button>
      </> : <button className="primary big" onClick={create}>Criar meu personagem</button>}
      <VoiceBar />
    </div>
  </div>
}

const GROUPS = [['instintos', 'Instintos', INSTINTOS, 9, 'O que vem do corpo. Todo teste começa por um deles.'], ['conhecimentos', 'Conhecimentos', CONHECIMENTOS, 7, 'O que você estudou.'], ['praticas', 'Práticas', PRATICAS, 7, 'O que suas mãos sabem fazer.']] as const
/** Criação guiada: três perguntas e a pessoa já está na mesa. */
export function Wizard({ done, close }: { done: (id: string) => void; close: () => void }) {
  const conn = useConn()
  const type = conn.system.sheetTypes.find(t => !t.gmOnly)!
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [img, setImg] = useState<string | null>(null)
  const [data, setData] = useState<any>(() => conn.system.newSheet(type.id))
  const full = !!conn.system.traits
  const last = full ? 2 : 0
  const extra = (g: string) => Object.values(data[g] as Record<string, number>).reduce((a, b) => a + b, 0) - (g === 'instintos' ? 6 : 0)
  const left = 7 - extra('conhecimentos') - extra('praticas')
  const finish = async () => done(await conn.create('sheet', { type: type.id, name: name.trim(), img, owners: [conn.me.id], shared: false, data }))
  const text = (k: string, label: string, ph: string) => <label>{label}<input value={data[k] ?? ''} placeholder={ph} maxLength={200} onChange={e => setData({ ...data, [k]: e.target.value })} /></label>
  const goal = (k: string, label: string, ph: string) => <label>{label}<input value={data.propositos?.[k] ?? ''} placeholder={ph} maxLength={200} onChange={e => setData({ ...data, propositos: { ...data.propositos, [k]: e.target.value } })} /></label>
  return (
    <div className="veil"><form className="wizard" role="dialog" aria-modal aria-label="Criar personagem" onSubmit={e => { e.preventDefault(); step < last ? setStep(step + 1) : void finish() }}>
      {step === 0 && <><h2>Quem é você?</h2>
        <div className="wizard-face">{img ? <img src={img} alt="Seu retrato" /> : <span className="avatar">{name[0] ?? '?'}</span>}<ImagePick label={img ? 'Trocar retrato' : 'Escolher retrato'} onPick={setImg} /></div>
        <label>Nome do personagem<input autoFocus required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
        {full && text('ocupacao', 'O que você faz para sobreviver?', 'Mecânica, enfermeiro, batedora…')}</>}
      {step === 1 && <><h2>O que trouxe você até aqui?</h2>
        {text('evento', 'Um momento que marcou sua vida', 'O dia em que o abrigo caiu…')}{goal('pessoal1', 'O que você quer para si?', 'Encontrar minha irmã')}{goal('coletivo', 'E para o grupo?', 'Chegar vivos ao litoral')}
        <p className="hint">Pode deixar em branco e decidir durante o jogo.</p></>}
      {step === 2 && <><h2>No que você é bom?</h2>
        <div className="wizard-traits">{GROUPS.map(([g, label, items, total, hint]) => {
          const rest = g === 'instintos' ? total - 6 - extra(g) : left
          return <div key={g}><h3>{label}</h3><p className="hint">{hint} {rest > 0 ? `Faltam ${rest}${g === 'instintos' ? '' : ' somando com o outro grupo'}.` : rest < 0 ? `Passou ${-rest}: combine com o mestre.` : 'Pontos completos.'}</p>
            {Object.entries(items).map(([k, n]) => { const v = data[g][k]; return <div key={k} className="wizard-line"><span>{n}</span><span className="stepper"><button type="button" aria-label={`Menos ${n}`} disabled={v <= (g === 'instintos' ? 1 : 0)} onClick={() => setData({ ...data, [g]: { ...data[g], [k]: v - 1 } })}>−</button><output>{v}</output><button type="button" aria-label={`Mais ${n}`} disabled={v >= 5} onClick={() => setData({ ...data, [g]: { ...data[g], [k]: v + 1 } })}>+</button></span></div> })}</div>
        })}</div></>}
      <footer><button type="button" className="link" onClick={() => (step ? setStep(step - 1) : close())}>{step ? 'Voltar' : 'Agora não'}</button>{last > 0 && <span className="hint">Passo {step + 1} de {last + 1}</span>}<button className="primary big">{step < last ? 'Continuar' : 'Entrar em cena'}</button></footer>
    </form></div>)
}
