import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { promisify } from 'node:util'
import type { Role } from '../shared/types.ts'
import { get, run } from './db.ts'

export interface User { id: string; name: string; kind: Role }
export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>
const SESSION_MS = 30 * 24 * 3600_000
const sha = (t: string) => createHash('sha256').update(t).digest('hex')

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await kdf(password, salt, 64)).toString('hex')}`
}
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(await kdf(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'))
}
const dummy = hashPassword('sem-conta')

const attempts = new Map<string, { n: number; until: number }>()
function throttle(key: string) {
  const now = Date.now()
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k)
  const a = attempts.get(key)
  if (!a || a.until < now) { attempts.set(key, { n: 1, until: now + 15 * 60_000 }); return }
  if (++a.n > 10) throw new HttpError(429, 'Muitas tentativas. Espere 15 minutos e tente de novo.')
}

export async function register(body: any): Promise<User> {
  const name = String(body.name ?? '').trim()
  const login = String(body.login ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const kind: Role = body.kind === 'mestre' ? 'mestre' : 'jogador'
  if (name.length < 2 || name.length > 40) throw new HttpError(400, 'O nome precisa ter de 2 a 40 caracteres.')
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) throw new HttpError(400, 'O usuário precisa ter de 3 a 30 letras sem acento, números, ponto, hífen ou sublinhado.')
  if (password.length < 8 || password.length > 200) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.')
  const pass = await hashPassword(password)
  const id = randomUUID()
  const r = run('INSERT OR IGNORE INTO users VALUES (?,?,?,?,?,?)', id, name, login, pass, kind, Date.now())
  if (!r.changes) throw new HttpError(409, 'Esse usuário já existe. Escolha outro ou entre na conta.')
  return { id, name, kind }
}

export async function login(body: any, ip: string): Promise<User> {
  const name = String(body.login ?? '').trim().toLowerCase().slice(0, 60)
  const key = `${ip}|${name}`
  throttle(key)
  const row = get<User & { pass: string }>('SELECT id, name, kind, pass FROM users WHERE login = ?', name)
  const ok = await checkPassword(String(body.password ?? '').slice(0, 200), row?.pass ?? await dummy)
  if (!row || !ok) throw new HttpError(401, 'Usuário ou senha incorretos.')
  attempts.delete(key)
  return { id: row.id, name: row.name, kind: row.kind }
}

export function openSession(userId: string) {
  const token = randomBytes(32).toString('hex')
  run('DELETE FROM sessions WHERE expires < ?', Date.now())
  run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS)
  return token
}
export function closeSession(req: IncomingMessage) {
  const t = readToken(req)
  if (t) run('DELETE FROM sessions WHERE token = ?', sha(t))
}
const readToken = (req: IncomingMessage) => /(?:^|;\s*)mesa=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1]

export function userFrom(req: IncomingMessage): User | null {
  const t = readToken(req)
  if (!t) return null
  return get<User>(
    'SELECT u.id, u.name, u.kind FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?',
    sha(t), Date.now()) ?? null
}
export function cookie(token: string | null, secure: boolean) {
  return `mesa=${token ?? ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure ? '; Secure' : ''}`
}
