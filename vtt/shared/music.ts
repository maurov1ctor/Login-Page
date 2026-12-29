import type { Music, Provider } from './types.ts'

/** Reconhece links do YouTube, do Spotify e de arquivos de áudio. */
export function parseMusicUrl(input: string): { provider: Provider; ref: string } | null {
  const text = input.trim()
  const uri = /^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]{10,40})$/.exec(text)
  if (uri) return { provider: 'spotify', ref: `${uri[1]}/${uri[2]}` }
  if (/^\/uploads\/[a-f0-9]{32}$/.test(text)) return { provider: 'audio', ref: text }
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`) } catch { return null }
  const host = u.hostname.replace(/^(www|m|music)\./, '')
  const okId = (id: string | null | undefined) => (id && /^[\w-]{11}$/.test(id) ? id : null)
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const seg = u.pathname.split('/').filter(Boolean)
    const id = host === 'youtu.be' ? okId(seg[0])
      : okId(u.searchParams.get('v')) ?? (['shorts', 'embed', 'live'].includes(seg[0]) ? okId(seg[1]) : null)
    if (id) return { provider: 'youtube', ref: id }
    const list = u.searchParams.get('list')
    return list && /^[\w-]{10,64}$/.test(list) ? { provider: 'youtube-list', ref: list } : null
  }
  if (host === 'open.spotify.com') {
    const m = /\/(track|album|playlist|episode|show)\/([A-Za-z0-9]{10,40})/.exec(u.pathname)
    return m ? { provider: 'spotify', ref: `${m[1]}/${m[2]}` } : null
  }
  if (u.protocol === 'https:' && /\.(mp3|ogg|oga|wav|m4a|flac|opus)$/i.test(u.pathname)) return { provider: 'audio', ref: u.href }
  return null
}

/** Posição atual da faixa, em segundos. */
export const musicPosition = (m: Music, now: number) => (m.playing ? Math.max(0, (now - m.startedAt) / 1000) : m.position)

export function neighborTrack(m: Music, step: 1 | -1): string | null {
  if (!m.tracks.length) return null
  const i = m.tracks.findIndex(t => t.id === m.currentId)
  if (i < 0) return m.tracks[0].id
  const n = i + step
  if (n >= 0 && n < m.tracks.length) return m.tracks[n].id
  return m.loop === 'all' ? m.tracks[(n + m.tracks.length) % m.tracks.length].id : null
}
