import type { VoicePeer } from '../../shared/types.ts'
import { audioCtx, buildFx, squelch, type Chain } from './fx.ts'
import type { TableConn } from './store.ts'

interface Link { pc: RTCPeerConnection; el: HTMLAudioElement; chain: Promise<unknown>; meter?: AnalyserNode; src?: MediaStreamAudioSourceNode }

/** Voz da mesa: malha WebRTC direta entre as pessoas, com o microfone passando pelos efeitos. */
export class Voice {
  on = false
  listenOnly = false
  muted = false
  holding = false
  always = false // efeito ligado o tempo todo
  fx = 'radio'
  amount = 0.5
  monitor = false
  recording = false
  peers: VoicePeer[] = []
  speaking = new Set<string>()
  volume = Number(localStorage.getItem('mesa-voz') ?? 1)
  private conn: TableConn
  private links = new Map<string, Link>()
  private mic: MediaStream | null = null
  private micNode: MediaStreamAudioSourceNode | null = null
  private cur: Chain | null = null
  private key = ''
  private gate!: GainNode
  private back!: GainNode
  private dest!: MediaStreamAudioDestinationNode
  private tape!: MediaStreamAudioDestinationNode
  private meter!: AnalyserNode
  private timer = 0

  constructor(conn: TableConn) { this.conn = conn }

  private setup() {
    if (this.gate) return
    const ctx = audioCtx()
    this.gate = new GainNode(ctx, { gain: 0 }); this.back = new GainNode(ctx, { gain: 0 })
    this.dest = ctx.createMediaStreamDestination(); this.tape = ctx.createMediaStreamDestination()
    this.meter = new AnalyserNode(ctx, { fftSize: 512 })
    this.gate.connect(this.dest); this.gate.connect(this.meter); this.back.connect(ctx.destination)
  }
  private async openMic() {
    this.setup()
    if (this.mic) return
    if (!navigator.mediaDevices) throw new Error('O microfone só funciona com HTTPS (ou em localhost).')
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }) }
    catch (e) { throw new Error((e as Error).name === 'NotFoundError' ? 'Nenhum microfone encontrado.' : 'O navegador bloqueou o microfone. Libere no ícone ao lado do endereço e tente de novo.') }
    this.micNode = audioCtx().createMediaStreamSource(this.mic)
  }
  private closeMic() {
    if ((this.on && !this.listenOnly) || this.recording || this.monitor) return
    this.mic?.getTracks().forEach(t => t.stop()); this.micNode?.disconnect(); this.cur?.stop()
    this.mic = this.micNode = this.cur = null; this.key = ''
  }
  get activeFx() { return this.holding || this.always || this.recording || this.monitor ? this.fx : 'limpa' }
  get live() { return this.on && !!this.mic && (!this.muted || this.holding) && !this.recording }

  /** Refaz a ligação do áudio e avisa a mesa depois de qualquer mudança. */
  private apply() {
    if (this.gate && this.micNode) {
      const key = `${this.activeFx}:${this.amount}`
      if (key !== this.key) {
        const next = buildFx(audioCtx(), this.activeFx, this.amount)
        this.cur?.stop(); this.micNode.disconnect()
        this.micNode.connect(next.input)
        next.output.connect(this.gate); next.output.connect(this.tape); next.output.connect(this.back)
        this.cur = next; this.key = key
      }
    }
    if (this.gate) {
      const now = audioCtx().currentTime
      this.gate.gain.setTargetAtTime(this.live ? 1 : 0, now, 0.02)
      this.back.gain.setTargetAtTime(this.monitor ? 0.9 : 0, now, 0.02)
    }
    if (this.on) this.announce()
    this.conn.touch()
  }
  private announce() { this.conn.op({ op: 'voice', on: true, muted: !this.live, fx: this.live ? this.activeFx : 'limpa' }) }
  set(p: Partial<Pick<Voice, 'muted' | 'always' | 'fx' | 'amount'>>) { Object.assign(this, p); this.apply() }

  async join(listenOnly = false) {
    this.setup()
    if (!listenOnly) await this.openMic()
    this.on = true; this.listenOnly = listenOnly; this.muted = listenOnly
    this.timer ||= window.setInterval(() => this.listen(), 130)
    this.apply()
    this.sync(this.peers)
  }
  leave() {
    this.on = false; this.holding = this.always = false
    for (const id of [...this.links.keys()]) this.drop(id)
    clearInterval(this.timer); this.timer = 0
    this.speaking = new Set()
    this.conn.op({ op: 'voice', on: false })
    this.closeMic(); if (this.gate) this.apply(); this.conn.touch()
  }
  destroy() { if (this.on) this.leave(); this.monitor = this.recording = false; this.closeMic() }
  /** A conexão caiu e voltou: o identificador mudou, então as chamadas recomeçam. */
  reconnected() { for (const id of [...this.links.keys()]) this.drop(id); if (this.on) this.announce() }

  /** Segurar para falar com o efeito. */
  async hold(down: boolean) {
    if (down === this.holding) return
    if (down && (!this.on || this.listenOnly)) { try { await this.join() } catch (e) { return this.conn.notify((e as Error).message) } this.muted = true }
    if (down) { this.holding = true; this.apply(); if (this.fx === 'radio') squelch(audioCtx(), this.dest) }
    else {
      if (this.fx === 'radio') squelch(audioCtx(), this.dest)
      this.holding = false; this.apply()
    }
  }
  async setMonitor(on: boolean) {
    try { if (on) await this.openMic(); this.monitor = on; this.apply(); this.closeMic(); this.conn.touch() } catch (e) { this.conn.notify((e as Error).message) }
  }

  /** Grava já com o efeito; devolve como parar e obter o arquivo. */
  async record(): Promise<() => Promise<File>> {
    await this.openMic()
    this.recording = true; this.apply()
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t))
    const rec = new MediaRecorder(this.tape.stream, type ? { mimeType: type } : {}), parts: Blob[] = []
    rec.ondataavailable = e => parts.push(e.data)
    if (this.fx === 'radio') squelch(audioCtx(), this.tape, audioCtx().currentTime + 0.05)
    rec.start()
    return () => new Promise(ok => {
      if (this.fx === 'radio') squelch(audioCtx(), this.tape)
      setTimeout(() => {
        rec.onstop = () => { this.recording = false; this.closeMic(); this.apply(); ok(new File(parts, `Transmissão ${new Date().toLocaleTimeString('pt-BR').replaceAll(':', '-')}.webm`, { type: rec.mimeType })) }
        rec.stop()
      }, 180)
    })
  }

  // ---- chamadas ----
  sync(peers: VoicePeer[]) {
    this.peers = peers
    if (!this.on) return
    const alive = new Set(peers.map(p => p.cid))
    for (const id of [...this.links.keys()]) if (!alive.has(id)) this.drop(id)
    if (!alive.has(this.conn.cid)) return
    // Só um dos lados liga, para as ofertas não se cruzarem
    for (const p of peers) if (p.cid !== this.conn.cid && this.conn.cid < p.cid && !this.links.has(p.cid)) void this.offer(p.cid)
  }
  private link(cid: string): Link {
    let l = this.links.get(cid)
    if (l) return l
    const pc = new RTCPeerConnection({ iceServers: this.conn.ice }), el = new Audio()
    el.autoplay = true; el.volume = this.volume
    l = { pc, el, chain: Promise.resolve() }
    this.links.set(cid, l)
    for (const t of this.dest.stream.getAudioTracks()) pc.addTrack(t, this.dest.stream)
    pc.onicecandidate = e => { if (e.candidate) this.conn.op({ op: 'rtc', to: cid, data: { candidate: e.candidate } }) }
    pc.ontrack = e => {
      const stream = e.streams[0] ?? new MediaStream([e.track]), ctx = audioCtx()
      el.srcObject = stream; el.play().catch(() => {})
      l!.src = ctx.createMediaStreamSource(stream); l!.meter = new AnalyserNode(ctx, { fftSize: 512 }); l!.src.connect(l!.meter)
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.conn.cid < cid) void this.offer(cid, true)
      this.conn.touch()
    }
    return l
  }
  connected(cid: string) { return this.links.get(cid)?.pc.connectionState === 'connected' }
  private offer(cid: string, iceRestart = false) {
    const l = this.link(cid)
    l.chain = l.chain.then(async () => { await l.pc.setLocalDescription(await l.pc.createOffer({ iceRestart })); this.conn.op({ op: 'rtc', to: cid, data: { sdp: l.pc.localDescription } }) }).catch(e => console.warn('[voz]', e))
  }
  signal(from: string, data: any) {
    if (!this.on || !data) return
    const l = this.link(from)
    l.chain = l.chain.then(async () => {
      if (data.candidate) return l.pc.addIceCandidate(data.candidate)
      if (!data.sdp) return
      await l.pc.setRemoteDescription(data.sdp)
      if (data.sdp.type === 'offer') { await l.pc.setLocalDescription(await l.pc.createAnswer()); this.conn.op({ op: 'rtc', to: from, data: { sdp: l.pc.localDescription } }) }
    }).catch(e => console.warn('[voz]', e))
  }
  private drop(cid: string) { const l = this.links.get(cid); if (!l) return; l.pc.close(); l.src?.disconnect(); l.el.srcObject = null; this.links.delete(cid) }
  setVolume(v: number) { this.volume = v; localStorage.setItem('mesa-voz', String(v)); for (const l of this.links.values()) l.el.volume = v; this.conn.touch() }

  level(m?: AnalyserNode) { if (!m) return 0; const d = new Float32Array(m.fftSize); m.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length) }
  private listen() {
    const next = new Set<string>()
    if (this.live && this.level(this.meter) > 0.012) next.add(this.conn.me.id)
    for (const p of this.peers) if (!p.muted && this.level(this.links.get(p.cid)?.meter) > 0.012) next.add(p.uid)
    if (next.size !== this.speaking.size || [...next].some(x => !this.speaking.has(x))) { this.speaking = next; this.conn.touch() }
  }
}
