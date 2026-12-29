import { Copy, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { facesFor } from '../../../shared/systems/index.ts'
import { Glyph } from '../glyphs.tsx'
import { useConn } from '../store.ts'
import { Check, TextInput } from '../ui.tsx'

export function TableSettings({ sfx, setSfx }: { sfx: number; setSfx: (v: number) => void }) {
  const conn = useConn()
  const { state, gm, system } = conn
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/convite/${state.invite}`
  const sym = system.symbolDice
  const faces = facesFor(system, state.settings)
  return (
    <div className="panel">
      {gm && <section className="settings">
        <label>Nome da mesa<TextInput maxLength={80} value={state.name} onCommit={v => v.trim() && conn.patchState({ name: v })} /></label>
        <label>Convite para jogadores<input readOnly value={link} onFocus={e => e.target.select()} /></label>
        <div className="row">
          <button className="primary" onClick={() => navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => conn.notify('Não consegui copiar. Selecione o link e copie.'))}><Copy size={15} />{copied ? 'Copiado' : 'Copiar convite'}</button>
          <button onClick={() => confirm('Trocar o convite? O link antigo deixa de funcionar.') && conn.op({ op: 'invite' })}><RefreshCw size={15} />Trocar</button>
        </div></section>}
      <label>Volume dos efeitos e do clima<input type="range" min={0} max={1} step={0.05} value={sfx} onChange={e => setSfx(Number(e.target.value))} /></label>
      <h3>Na mesa</h3>
      <ul className="people">{conn.members.map(m => (
        <li key={m.id}><i className={m.online ? 'online' : ''} aria-label={m.online ? 'conectado' : 'ausente'} role="img" /><b>{m.name}</b><small>{m.role}</small>
          {gm && m.role === 'jogador' && <button className="link" onClick={() => confirm(`Remover ${m.name} da mesa? As fichas continuam aqui.`) && conn.op({ op: 'kick', uid: m.id })}>Remover</button>}</li>))}</ul>
      {gm && <section className="settings"><h3>Música</h3>
        <Check checked={state.settings.playersMusic} onChange={v => conn.patchState({ 'settings.playersMusic': v })}>Jogadores podem controlar a música</Check></section>}
      {gm && sym && <details className="settings"><summary>Faces dos dados</summary>
        <p className="hint">Confira com seu livro ou kit de dados, principalmente o d10 e o d12. Use {sym.symbols.map(s => `${s.key} para ${s.name}`).join(', ')}. Deixe vazio para face em branco.</p>
        {Object.entries(faces).map(([die, list]) => (
          <fieldset key={die} className="faces"><legend>{die}</legend>{list.map((f, i) => (
            <label key={i}>{i + 1}<TextInput aria-label={`${die}, face ${i + 1}`} maxLength={8} value={f} onCommit={v => {
              const clean = [...v.toUpperCase()].filter(c => sym.symbols.some(s => s.key === c)).join('')
              conn.patchState({ 'settings.faces': { ...faces, [die]: list.with(i, clean) } })
            }} /><span>{[...f].map((k, n) => <Glyph key={n} k={k} size={13} color={sym.symbols.find(s => s.key === k)?.color} />)}</span></label>))}</fieldset>))}
        {state.settings.faces && <button onClick={() => conn.patchState({ 'settings.faces': null })}>Voltar ao padrão</button>}
      </details>}
      <p className="hint">Sistema: {system.name}. Ferramenta feita por fãs, sem vínculo com os autores ou editoras.</p>
    </div>)
}
