import { randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { unlink, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { WebSocketServer } from 'ws'
import { SYSTEMS } from '../shared/systems/index.ts'
import type { Role } from '../shared/types.ts'
import * as auth from './auth.ts'
import { all, get, run, UPLOAD_DIR } from './db.ts'
import { blankScene, blankState, newInvite, Room } from './room.ts'

const { HttpError } = auth
const PORT = Number(process.env.PORT ?? 3000)
const SECURE = process.env.COOKIE_SECURE === '1'
const TRUST_PROXY = process.env.TRUST_PROXY === '1'
const DIST = resolve(import.meta.dirname, '../dist')
const MAX_UPLOAD = 40 * 1024 * 1024
const TABLE_QUOTA = 1024 * 1024 * 1024

const rooms = new Map<string, Room>()
function room(id: string) {
  // Salas vazias saem da memória; tudo já está gravado no banco.
  for (const [k, r] of rooms) if (r.empty && k !== id) rooms.delete(k)
  let r = rooms.get(id)
  if (!r) rooms.set(id, (r = new Room(id)))
  return r
}
const roleIn = (tableId: string, uid: string) =>
  get<{ role: Role }>('SELECT role FROM members WHERE table_id = ? AND user_id = ?', tableId, uid)?.role

async function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > max) throw new HttpError(413, `Arquivo grande demais. O limite é ${Math.round(max / 1024 / 1024)} MB.`)
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}
async function json(req: IncomingMessage) {
  try { const v = JSON.parse((await readBody(req, 64 * 1024)).toString() || '{}'); return v && typeof v === 'object' ? v : {} } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(400, 'Pedido inválido.')
  }
}
function reply(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** O tipo vem do conteúdo, nunca do nome do arquivo. SVG fica de fora porque pode carregar script. */
function sniff(b: Buffer): string | null {
  if (b.length < 8) return null
  const s = b.subarray(0, 16).toString('latin1')
  if (s.startsWith('\x89PNG')) return 'image/png'
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (s.startsWith('GIF8')) return 'image/gif'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE') return 'audio/wav'
  if (s.startsWith('OggS')) return 'audio/ogg'
  if (s.startsWith('fLaC')) return 'audio/flac'
  if (s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
  if (s.slice(4, 8) === 'ftyp' && /^(M4A|iso|mp4)/.test(s.slice(8, 11))) return 'audio/mp4' // Safari grava voz assim
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm'
  return null
}

async function api(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams) {
  const method = req.method ?? 'GET'
  // Cabeçalho próprio + SameSite=Lax barram pedidos forjados por outros sites.
  if (method !== 'GET' && req.headers['x-mesa'] !== '1') throw new HttpError(403, 'Pedido recusado.')
  const route = `${method} ${path}`

  if (route === 'POST /api/register' || route === 'POST /api/login') {
    const body = await json(req)
    const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || req.socket.remoteAddress || ''
    const user = path.endsWith('register') ? await auth.register(body) : await auth.login(body, ip)
    return reply(res, 200, { user }, { 'Set-Cookie': auth.cookie(auth.openSession(user.id), SECURE) })
  }
  const user = auth.userFrom(req)
  if (route === 'GET /api/me') return reply(res, 200, { user })
  if (!user) throw new HttpError(401, 'Entre na sua conta para continuar.')
  if (route === 'POST /api/logout') {
    auth.closeSession(req)
    return reply(res, 200, {}, { 'Set-Cookie': auth.cookie(null, SECURE) })
  }
  if (route === 'GET /api/tables') {
    const rows = all<any>(`SELECT t.id, t.state, m.role, o.name AS gm, (SELECT COUNT(*) FROM members x WHERE x.table_id = t.id) AS people
      FROM members m JOIN tables t ON t.id = m.table_id JOIN users o ON o.id = t.owner_id WHERE m.user_id = ? ORDER BY t.created DESC`, user.id)
    return reply(res, 200, { tables: rows.map(({ state, ...r }) => { 
      const s = JSON.parse(state)
      const scene = r.role === 'mestre' && get<{ data: string }>('SELECT data FROM docs WHERE id = ? AND table_id = ?', s.activeSceneId, r.id) // jogador poderia ver um mapa ainda coberto
      return { ...r, name: s.name, system: s.system, cover: scene ? JSON.parse(scene.data).bg : null } }) })
  }
  if (route === 'POST /api/tables') {
    if (user.kind !== 'mestre') throw new HttpError(403, 'Só contas de mestre criam mesas.')
    const body = await json(req)
    const name = String(body.name ?? '').trim().slice(0, 80)
    if (!name) throw new HttpError(400, 'Dê um nome para a mesa.')
    if (!SYSTEMS.some(s => s.id === body.system)) throw new HttpError(400, 'Escolha um sistema.')
    const id = randomUUID(), invite = newInvite()
    const state = blankState(name, body.system, invite)
    run('INSERT INTO tables VALUES (?,?,?,?,?)', id, user.id, invite, JSON.stringify(state), Date.now())
    run("INSERT INTO members VALUES (?,?,'mestre')", id, user.id)
    const sceneId = randomUUID()
    run('INSERT INTO docs VALUES (?,?,?,?)', sceneId, id, 'scene', JSON.stringify(blankScene('Primeira cena')))
    run('UPDATE tables SET state = ? WHERE id = ?', JSON.stringify({ ...state, activeSceneId: sceneId }), id)
    return reply(res, 201, { id })
  }
  if (route === 'POST /api/join') {
    const code = String((await json(req)).code ?? '').trim().split('/').pop()!
    const t = get<{ id: string }>('SELECT id FROM tables WHERE invite = ?', code)
    if (!t) throw new HttpError(404, 'Convite inválido ou trocado. Peça um novo ao mestre.')
    run("INSERT OR IGNORE INTO members VALUES (?,?,'jogador')", t.id, user.id)
    return reply(res, 200, { id: t.id })
  }

  const m = /^\/api\/tables\/([\w-]{36})(\/assets(?:\/([a-f0-9]{32}))?)?$/.exec(path)
  if (m) {
    const [, tableId, assets, assetId] = m
    const role = roleIn(tableId, user.id)
    if (!role) throw new HttpError(404, 'Mesa não encontrada.')
    if (!assets && method === 'DELETE') {
      if (role === 'jogador') { // sair da mesa
        run('DELETE FROM members WHERE table_id = ? AND user_id = ?', tableId, user.id)
        return reply(res, 200, {})
      }
      const files = all<{ id: string }>('SELECT id FROM assets WHERE table_id = ?', tableId)
      rooms.get(tableId)?.closeAll('O mestre apagou esta mesa.')
      rooms.delete(tableId)
      run('DELETE FROM tables WHERE id = ?', tableId)
      await Promise.allSettled(files.map(f => unlink(join(UPLOAD_DIR, f.id))))
      return reply(res, 200, {})
    }
    if (assets && !assetId && method === 'GET') {
      // Jogadores só listam o que eles mesmos enviaram: a biblioteca do mestre pode ter spoilers.
      const rows = all('SELECT id, name, mime, size FROM assets WHERE table_id = ? AND (user_id = ? OR ?) ORDER BY created DESC', tableId, user.id, role === 'mestre' ? 1 : 0)
      return reply(res, 200, { assets: rows })
    }
    if (assets && !assetId && method === 'POST') {
      const data = await readBody(req, MAX_UPLOAD)
      const mime = sniff(data)
      if (!mime) throw new HttpError(415, 'Formato não aceito. Use PNG, JPG, WebP, GIF, MP3, OGG, WAV, FLAC ou M4A.')
      const used = get<{ s: number }>('SELECT COALESCE(SUM(size),0) AS s FROM assets WHERE table_id = ?', tableId)!.s
      if (used + data.length > TABLE_QUOTA) throw new HttpError(413, 'A mesa atingiu 1 GB de arquivos. Apague alguns para enviar mais.')
      const id = randomBytes(16).toString('hex')
      const name = (query.get('name') ?? 'arquivo').slice(0, 120)
      await writeFile(join(UPLOAD_DIR, id), data, { flag: 'wx' })
      run('INSERT INTO assets VALUES (?,?,?,?,?,?,?)', id, tableId, user.id, name, mime, data.length, Date.now())
      return reply(res, 201, { asset: { id, name, mime, size: data.length } })
    }
    if (assetId && method === 'DELETE') {
      const r = run('DELETE FROM assets WHERE id = ? AND table_id = ? AND (user_id = ? OR ?)', assetId, tableId, user.id, role === 'mestre' ? 1 : 0)
      if (!r.changes) throw new HttpError(404, 'Arquivo não encontrado.')
      await unlink(join(UPLOAD_DIR, assetId)).catch(() => {})
      return reply(res, 200, {})
    }
  }
  throw new HttpError(404, 'Endereço não encontrado.')
}

function sendFile(req: IncomingMessage, res: ServerResponse, file: string, headers: Record<string, string>) {
  const size = statSync(file).size
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
  const start = range ? Number(range[1]) : 0
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (range && start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end() }
  res.writeHead(range ? 206 : 200, {
    ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1),
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  })
  if (req.method === 'HEAD' || size === 0) return res.end()
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
}

function upload(req: IncomingMessage, res: ServerResponse, id: string) {
  const user = auth.userFrom(req)
  const a = user && get<{ mime: string }>(
    'SELECT a.mime FROM assets a JOIN members m ON m.table_id = a.table_id WHERE a.id = ? AND m.user_id = ?', id, user.id)
  const file = join(UPLOAD_DIR, id)
  if (!a || !existsSync(file)) { res.writeHead(404); return res.end() }
  sendFile(req, res, file, { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=31536000, immutable' })
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.ico': 'image/x-icon',
}
function page(req: IncomingMessage, res: ServerResponse, path: string) {
  let file = resolve(DIST, '.' + path)
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html')
  if (!existsSync(file)) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Rode "npm run build" antes de "npm start".') }
  sendFile(req, res, file, {
    'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
}

const CSP = [
  "default-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob: https:", "style-src 'self' 'unsafe-inline'",
  "script-src 'self' https://www.youtube.com https://open.spotify.com https://*.spotifycdn.com",
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com',
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'self'",
].join('; ')

const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin') // o player do YouTube exige a origem
  res.setHeader('Content-Security-Policy', CSP)
  let url: URL, path: string
  try { url = new URL(req.url ?? '/', 'http://x'); path = decodeURIComponent(url.pathname) } catch { res.writeHead(400); return void res.end() }
  if (path === '/healthz') return void res.end('ok')
  const up = /^\/uploads\/([a-f0-9]{32})$/.exec(path)
  if (up) return void upload(req, res, up[1])
  if (!path.startsWith('/api/')) return void page(req, res, path)
  api(req, res, path, url.searchParams).catch(e => {
    if (!(e instanceof HttpError)) console.error('[api]', e)
    if (res.headersSent) return res.destroy()
    reply(res, e instanceof HttpError ? e.status : 500, { error: e instanceof HttpError ? e.message : 'Erro no servidor. Tente de novo.' })
  })
})

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
server.on('upgrade', (req, socket, head) => {
  const deny = (code: string) => { socket.write(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`); socket.destroy() }
  const id = /^\/ws\/([\w-]{36})$/.exec(req.url ?? '')?.[1]
  let sameOrigin = !req.headers.origin
  try { sameOrigin ||= new URL(req.headers.origin!).host === req.headers.host } catch { /* origem inválida */ }
  if (!id || !sameOrigin) return deny('403 Forbidden')
  const user = auth.userFrom(req)
  const role = user && roleIn(id, user.id)
  if (!user) return deny('401 Unauthorized')
  wss.handleUpgrade(req, socket, head, ws => {
    if (!role) return ws.close(4001, 'Você não faz parte desta mesa.')
    alive.add(ws)
    ws.on('pong', () => alive.add(ws))
    ws.on('error', () => ws.terminate())
    room(id).join(ws, user, role)
  })
})
const alive = new WeakSet<object>()
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.delete(ws)) { ws.terminate(); continue }
    ws.ping()
  }
}, 30_000).unref()

server.listen(PORT, () => console.log(`Mesa no ar em http://localhost:${PORT}`))
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(0))
