import { audioCtx, buildFx, squelch, type Chain } from './fx.ts'
import type { TableConn } from './store.ts'

/** Transmissão de mão única: só o mestre fala, e quem está com a mesa aberta escuta. */
export class Voice {
  on = false // mestre: microfone ligado
  holding = false
  open = false // mestre: no ar sem precisar segurar
  fx = 'radio'
  amount = 0.5
  monitor = false
  recording = false
  listeners: string[] = []
  /** Quem está transmitindo agora, visto pelo jogador. */
  source: { cid: string; fx: string; live: boolean } | null = null
  private volume = 0.6
  private conn: TableConn
  private links = new Map<string, { pc: RTCPeerConnection; chain: Promise<unknown>; el?: HTMLAudioElement }>()
  private mic: MediaStream | null = null
  private micNode: MediaStreamAudioSourceNode | null = null
  private cur: Chain | null = null
  private key = ''
  private gate!: GainNode
  private back!: GainNode
  private dest!: MediaStreamAudioDestinationNode
  private tape!: MediaStreamAudioDestinationNode

  constructor(conn: TableConn) { this.conn = conn }

  // ---- mestre ----
  private async openMic() {
    if (!this.gate) {
      const ctx = audioCtx()
      this.gate = new GainNode(ctx, { gain: 0 }); this.back = new GainNode(ctx, { gain: 0 })
      this.dest = ctx.createMediaStreamDestination(); this.tape = ctx.createMediaStreamDestination()
      this.gate.connect(this.dest); this.back.connect(ctx.destination)
    }
    if (this.mic) return
    if (!navigator.mediaDevices) throw new Error('O microfone só funciona com HTTPS (ou em localhost).')
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }) }
    catch (e) { throw new Error((e as Error).name === 'NotFoundError' ? 'Nenhum microfone encontrado.' : 'O navegador bloqueou o microfone. Libere no ícone ao lado do endereço.') }
    this.micNode = audioCtx().createMediaStreamSource(this.mic)
  }
  private closeMic() {
    if (this.on || this.recording || this.monitor) return
    this.mic?.getTracks().forEach(t => t.stop()); this.micNode?.disconnect(); this.cur?.stop()
    this.mic = this.micNode = this.cur = null; this.key = ''
  }
  get live() { return this.on && (this.open || this.holding) && !this.recording }
  private apply() {
    const key = `${this.fx}:${this.amount}`
    if (this.micNode && key !== this.key) {
      const next = buildFx(audioCtx(), this.fx, this.amount)
      this.cur?.stop(); this.micNode.disconnect(); this.micNode.connect(next.input)
      for (const out of [this.gate, this.tape, this.back]) next.output.connect(out)
      this.cur = next; this.key = key
    }
    if (this.gate) {
      const now = audioCtx().currentTime
      this.gate.gain.setTargetAtTime(this.live ? 1 : 0, now, 0.02)
      this.back.gain.setTargetAtTime(this.monitor ? 0.9 : 0, now, 0.02)
    }
    if (this.on) this.announce()
    this.conn.touch()
  }
  private announce() { this.conn.op({ op: 'voice', on: true, live: this.live, fx: this.fx }) }
  set(p: Partial<Pick<Voice, 'open' | 'fx' | 'amount'>>) { Object.assign(this, p); this.apply() }
  async start() {
    if (this.on) return
    await this.openMic()
    this.on = true; this.apply(); this.dial()
  }
  leave() {
    this.on = this.holding = this.open = false
    this.dropAll(); this.conn.op({ op: 'voice', on: false }); this.closeMic(); this.apply()
  }
  async hold(down: boolean) {
    if (down === this.holding || (down && this.recording)) return
    this.holding = down
    if (down) {
      try { await this.start() } catch (e) { this.holding = false; return this.conn.notify((e as Error).message) }
      this.apply()
      if (this.holding && this.fx === 'radio') squelch(audioCtx(), this.dest)
    } else { if (this.on && this.fx === 'radio') squelch(audioCtx(), this.dest); this.apply() }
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
  /** Liga para cada jogador conectado que ainda não está escutando. */
  private dial() {
    if (!this.on) return
    for (const id of [...this.links.keys()]) if (!this.listeners.includes(id)) this.drop(id)
    for (const id of this.listeners) if (!this.links.has(id)) this.offer(id)
  }
  private offer(cid: string, iceRestart = false) {
    const l = this.link(cid)
    l.chain = l.chain.then(async () => { await l.pc.setLocalDescription(await l.pc.createOffer({ iceRestart })); this.send(cid, { sdp: l.pc.localDescription }) }).catch(e => console.warn('[voz]', e))
  }

  // ---- os dois lados ----
  sync(source: Voice['source'], listeners: string[]) {
    this.source = source; this.listeners = listeners
    if (this.conn.gm) return this.dial()
    for (const id of [...this.links.keys()]) if (id !== source?.cid) this.drop(id)
  }
  reconnected() { this.dropAll(); if (this.on) this.announce() }
  setVolume(v: number) { this.volume = v; for (const l of this.links.values()) if (l.el) l.el.volume = v }
  destroy() { if (this.on) this.leave(); this.monitor = this.recording = false; this.closeMic(); this.dropAll() }
  private send(to: string, data: unknown) { this.conn.op({ op: 'rtc', to, data }) }
  private link(cid: string) {
    const old = this.links.get(cid)
    if (old) return old
    const pc = new RTCPeerConnection({ iceServers: this.conn.ice })
    const l: { pc: RTCPeerConnection; chain: Promise<unknown>; el?: HTMLAudioElement } = { pc, chain: Promise.resolve() }
    this.links.set(cid, l)
    if (this.conn.gm) for (const t of this.dest.stream.getAudioTracks()) pc.addTransceiver(t, { direction: 'sendonly', streams: [this.dest.stream] })
    pc.onicecandidate = e => { if (e.candidate) this.send(cid, { candidate: e.candidate }) }
    pc.ontrack = e => {
      const el = (l.el = new Audio())
      el.srcObject = e.streams[0] ?? new MediaStream([e.track]); el.volume = this.volume
      // Sem um clique na página o navegador segura o som; toca no primeiro que vier
      el.play().catch(() => { this.conn.notify('Clique em qualquer lugar para liberar o som.'); addEventListener('pointerdown', () => void el.play().catch(() => {}), { once: true }) })
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && this.conn.gm) this.offer(cid, true) }
    return l
  }
  signal(from: string, data: any) {
    if (!data || (this.conn.gm && !this.links.has(from))) return
    const l = this.link(from)
    l.chain = l.chain.then(async () => {
      if (data.candidate) return l.pc.addIceCandidate(data.candidate)
      if (!data.sdp) return
      await l.pc.setRemoteDescription(data.sdp)
      if (data.sdp.type === 'offer') { await l.pc.setLocalDescription(await l.pc.createAnswer()); this.send(from, { sdp: l.pc.localDescription }) }
    }).catch(e => console.warn('[voz]', e))
  }
  private drop(cid: string) { const l = this.links.get(cid); if (!l) return; l.pc.close(); if (l.el) l.el.srcObject = null; this.links.delete(cid) }
  private dropAll() { for (const id of [...this.links.keys()]) this.drop(id) }
}
