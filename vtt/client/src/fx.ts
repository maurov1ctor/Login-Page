// Efeitos de voz e sons de cena, tudo sintetizado no navegador: nenhum áudio externo.
export interface VoiceFx { name: string; hint: string; caption: string }
export const VOICE_FX: Record<string, VoiceFx> = {
  limpa: { name: 'Sua voz', hint: 'Sem efeito', caption: '' },
  radio: { name: 'Rádio', hint: 'Chiado e falhas no sinal', caption: 'Transmissão de rádio' },
  telefone: { name: 'Interfone', hint: 'Voz fina e abafada', caption: 'Alguém no interfone' },
  megafone: { name: 'Megafone', hint: 'Estourado, com eco curto', caption: 'Voz de megafone' },
  monstro: { name: 'Criatura', hint: 'Grave e pesada', caption: 'Uma criatura fala' },
  espectro: { name: 'Espectro', hint: 'Aguda, com eco longo', caption: 'Uma voz sem corpo' },
  caverna: { name: 'Túnel', hint: 'Eco de lugar fechado', caption: 'Uma voz ecoa no túnel' },
  maquina: { name: 'Máquina', hint: 'Metálica', caption: 'Voz de máquina' },
}
export interface Chain { input: AudioNode; output: AudioNode; stop(): void }

function buffer(ctx: BaseAudioContext, seconds: number, f: (i: number, n: number) => number) {
  const n = Math.ceil(seconds * ctx.sampleRate), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = f(i, n)
  return b
}
const noise = (ctx: BaseAudioContext, s = 2) => buffer(ctx, s, () => Math.random() * 2 - 1)
const reverb = (ctx: BaseAudioContext, s: number, decay: number) => {
  const c = ctx.createConvolver()
  c.buffer = buffer(ctx, s, (i, n) => (Math.random() * 2 - 1) * (1 - i / n) ** decay)
  return c
}
const drive = (ctx: BaseAudioContext, k: number) => {
  const w = ctx.createWaveShaper()
  w.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * k))
  return w
}
const filter = (ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, Q = 0.7, gain = 0) => new BiquadFilterNode(ctx, { type, frequency, Q, gain })
const vol = (ctx: BaseAudioContext, gain: number) => new GainNode(ctx, { gain })
const link = (...n: AudioNode[]) => n.reduce((a, b) => a.connect(b))

/** Muda o tom com duas linhas de atraso em rampa que se revezam. */
function pitch(ctx: BaseAudioContext, ratio: number, run: AudioScheduledSourceNode[]) {
  const T = 0.09, depth = Math.abs(1 - ratio) * T
  const ramp = buffer(ctx, T, (i, n) => (ratio < 1 ? i / n : 1 - i / n) * depth)
  const win = buffer(ctx, T, (i, n) => Math.sin(Math.PI * i / n) ** 2)
  const input = vol(ctx, 1), output = vol(ctx, 1)
  for (const offset of [0, T / 2]) {
    const d = ctx.createDelay(1), g = vol(ctx, 0)
    for (const [b, p] of [[ramp, d.delayTime], [win, g.gain]] as const) {
      const s = new AudioBufferSourceNode(ctx, { buffer: b, loop: true })
      s.connect(p); s.start(0, offset); run.push(s)
    }
    link(input, d, g, output)
  }
  return { input, output }
}

export function buildFx(ctx: BaseAudioContext, id: string, amount = 0.5): Chain {
  const input = vol(ctx, 1), output = vol(ctx, 1), run: AudioScheduledSourceNode[] = []
  const loop = (b: AudioBuffer) => { const s = new AudioBufferSourceNode(ctx, { buffer: b, loop: true }); s.start(); run.push(s); return s }
  switch (id) {
    case 'radio': {
      // Falhas no sinal: envelope aleatório de 7 s em laço; quanto mais interferência, mais buracos
      let level = 1, left = 0
      const signal = buffer(ctx, 7, () => {
        if (left-- <= 0) { const bad = Math.random() < 0.05 + amount * 0.3; level = bad ? Math.random() * 0.25 : 1; left = ctx.sampleRate * (bad ? 0.03 + Math.random() * 0.14 : 0.1 + Math.random() * 0.5) }
        return level
      })
      const cut = vol(ctx, 0)
      loop(signal).connect(cut.gain)
      link(input, filter(ctx, 'highpass', 480, 0.9), filter(ctx, 'lowpass', 2600, 0.9), vol(ctx, 2.5), drive(ctx, 2 + amount * 3), cut, vol(ctx, 0.75), output)
      link(loop(noise(ctx, 3)), filter(ctx, 'bandpass', 2100, 0.5), vol(ctx, 0.03 + amount * 0.16), output)
      link(loop(buffer(ctx, 5, () => (Math.random() < 0.00004 + amount * 0.0002 ? Math.random() * 2 - 1 : 0))), filter(ctx, 'bandpass', 1500, 0.4), vol(ctx, 1.4), output)
      const hum = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 120 }); hum.start(); run.push(hum)
      link(hum, filter(ctx, 'highpass', 400), vol(ctx, 0.02 * amount), output)
      break
    }
    case 'telefone': link(input, filter(ctx, 'highpass', 600, 1.2), filter(ctx, 'lowpass', 2300, 1.4), vol(ctx, 4), drive(ctx, 2.4), output); break
    case 'megafone': {
      const m = link(input, filter(ctx, 'highpass', 450), filter(ctx, 'peaking', 1700, 1, 10), vol(ctx, 3), drive(ctx, 6), filter(ctx, 'lowpass', 4200), vol(ctx, 0.6))
      m.connect(output); link(m, new DelayNode(ctx, { delayTime: 0.13 }), vol(ctx, 0.35), output)
      break
    }
    case 'monstro': {
      const a = pitch(ctx, 0.72 - amount * 0.2, run), b = pitch(ctx, 0.5, run)
      input.connect(a.input); input.connect(b.input)
      const mix = vol(ctx, 1)
      a.output.connect(mix); link(b.output, vol(ctx, 0.5), mix)
      link(mix, filter(ctx, 'lowshelf', 220, 0.7, 7), drive(ctx, 1.8), output)
      break
    }
    case 'espectro': {
      const p = pitch(ctx, 1.25, run)
      input.connect(p.input)
      const thin = link(p.output, filter(ctx, 'highpass', 350)) as AudioNode
      link(thin, vol(ctx, 1.4), output); link(thin, reverb(ctx, 3.2, 2), vol(ctx, 1 + amount * 1.4), output)
      break
    }
    case 'caverna': link(input, vol(ctx, 0.7), output); link(input, reverb(ctx, 2.2, 3), vol(ctx, 0.3 + amount * 0.6), output); break
    case 'maquina': {
      const ring = vol(ctx, 0), osc = new OscillatorNode(ctx, { type: 'square', frequency: 40 + amount * 50 })
      osc.connect(ring.gain); osc.start(); run.push(osc)
      link(input, ring, filter(ctx, 'peaking', 1200, 1.5, 6), vol(ctx, 0.8), output); link(input, vol(ctx, 0.2), output)
      break
    }
    default: input.connect(output)
  }
  return { input, output, stop: () => { run.forEach(s => s.stop()); input.disconnect(); output.disconnect() } }
}

/** Bipe e estalo de quando se aperta ou solta o botão do rádio. */
export function squelch(ctx: BaseAudioContext, out: AudioNode, at = ctx.currentTime) {
  const n = new AudioBufferSourceNode(ctx, { buffer: noise(ctx, 0.14) }), g = vol(ctx, 0.35)
  link(n, filter(ctx, 'bandpass', 1900, 0.8), g, out); n.start(at)
}

// ---- sons de cena ----
export const SOUNDS: Record<string, string> = {
  estatica: 'Estática', trovao: 'Trovão', batidas: 'Batidas na porta', alarme: 'Alarme', coracao: 'Coração', impacto: 'Impacto', tiro: 'Tiro', suspense: 'Suspense', rosnado: 'Rosnado', sinal: 'Sinal de rádio',
}
export function playSound(ctx: BaseAudioContext, out: AudioNode, id: string) {
  const t = ctx.currentTime + 0.02
  const env = (points: [number, number][]) => { const g = vol(ctx, 0); g.gain.setValueAtTime(0.0001, t); for (const [s, v] of points) g.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + s); return g }
  const hiss = (len: number, type: BiquadFilterType, f: number, q: number, e: [number, number][]) => { const n = new AudioBufferSourceNode(ctx, { buffer: noise(ctx, len) }); link(n, filter(ctx, type, f, q), env(e), out); n.start(t); return n }
  const tone = (type: OscillatorType, f0: number, f1: number, len: number, e: [number, number][], through: AudioNode[] = []) => { const o = new OscillatorNode(ctx, { type, frequency: f0 }); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); link(o, ...through, env(e), out); o.start(t); o.stop(t + len) }
  switch (id) {
    case 'estatica': hiss(1.6, 'bandpass', 2000, 0.4, [[0.02, 0.5], [0.5, 0.2], [0.6, 0.5], [1.4, 0.3], [1.6, 0]]); break
    case 'trovao': hiss(4.5, 'lowpass', 1400, 0.3, [[0.02, 1], [0.25, 0.3], [0.4, 0.8], [1.2, 0.4], [4.4, 0]]); tone('sine', 70, 28, 4, [[0.05, 0.9], [4, 0]]); break
    case 'batidas': for (const s of [0, 0.32, 0.64]) { hiss(1, 'lowpass', 420, 3, [[s, 0], [s + 0.008, 1], [s + 0.13, 0]]); tone('sine', 130, 60, 1, [[s, 0], [s + 0.008, 0.9], [s + 0.16, 0]]) } break
    case 'alarme': for (let i = 0; i < 4; i++) tone('square', i % 2 ? 620 : 830, i % 2 ? 600 : 850, 2.8, [[i * 0.7, 0], [i * 0.7 + 0.02, 0.22], [i * 0.7 + 0.62, 0.22], [i * 0.7 + 0.68, 0]], [filter(ctx, 'lowpass', 1900)]); break
    case 'coracao': for (let i = 0; i < 4; i++) for (const [o, v] of [[0, 1], [0.24, 0.6]]) tone('sine', 68, 40, 4.4, [[i + o, 0], [i + o + 0.02, v], [i + o + 0.19, 0]]); break
    case 'impacto': tone('sine', 110, 26, 1.6, [[0.005, 1], [1.6, 0]], [drive(ctx, 3)]); hiss(0.6, 'lowpass', 900, 0.5, [[0.005, 0.9], [0.5, 0]]); break
    case 'tiro': hiss(1.4, 'lowpass', 5200, 0.3, [[0.002, 1], [0.09, 0.35], [1.3, 0]]); tone('sine', 170, 40, 0.3, [[0.002, 1], [0.3, 0]]); break
    case 'suspense': for (const f of [110, 116.5, 233, 247]) tone('sawtooth', f, f * 1.06, 5, [[2.6, 0.14], [3.2, 0.18], [5, 0]], [filter(ctx, 'lowpass', 700)]); break
    case 'rosnado': { const w = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 23 }), am = vol(ctx, 0.4), d = vol(ctx, 0.6); link(w, d); d.connect(am.gain); w.start(t); w.stop(t + 2.2); tone('sawtooth', 88, 52, 2.2, [[0.3, 0.6], [1.3, 0.8], [2.2, 0]], [am, drive(ctx, 3), filter(ctx, 'lowpass', 620, 2)]); break }
    case 'sinal': for (let i = 0; i < 6; i++) tone('sine', 1150, 1149, 2.2, [[i * 0.3, 0], [i * 0.3 + 0.01, 0.25], [i * 0.3 + (i % 3 === 2 ? 0.2 : 0.07), 0.25], [i * 0.3 + (i % 3 === 2 ? 0.22 : 0.09), 0]]); hiss(2.2, 'bandpass', 2000, 0.4, [[0.05, 0.08], [2, 0.08], [2.2, 0]]); break
  }
}
/** Som contínuo do clima; devolve como parar. */
export function weatherSound(ctx: BaseAudioContext, out: AudioNode, effect: string, level: number) {
  const rain = effect === 'chuva'
  const n = new AudioBufferSourceNode(ctx, { buffer: noise(ctx, 5), loop: true })
  const f = filter(ctx, rain ? 'highpass' : 'bandpass', rain ? 1100 : 380, rain ? 0.4 : 1.6)
  const g = vol(ctx, 0)
  g.gain.linearRampToValueAtTime((rain ? 0.1 : 0.22) * (0.4 + level), ctx.currentTime + 2)
  const lfo = new OscillatorNode(ctx, { frequency: 0.13 }), sway = vol(ctx, rain ? 120 : 190)
  link(lfo, sway); sway.connect(f.frequency); link(n, f, g, out); n.start(); lfo.start()
  return () => { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.4); n.stop(ctx.currentTime + 2); lfo.stop(ctx.currentTime + 2) }
}

let shared: AudioContext | null = null
export function audioCtx() {
  shared ??= new AudioContext()
  if (shared.state === 'suspended') void shared.resume()
  return shared
}
// O navegador só libera som depois de um gesto da pessoa.
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (shared?.state === 'suspended') void shared.resume() }, { capture: true })
