import { useMemo } from 'react'

// Horizonte da cidade tomada pela mata, gerado por semente: cada mesa tem o seu.
const LIGHT = {
  aurora: { sky: ['#f7dc94', '#f0b980', '#7fb39d'], sun: '#fff3c9', far: '#79aa97', mid: '#3f7a69', near: '#1d4a3f', front: '#0f2f28', win: '#f7dc94' },
  manha: { sky: ['#e9f0c4', '#b3d8bd', '#6fb1a5'], sun: '#fdf8dc', far: '#83b9a6', mid: '#438470', near: '#205245', front: '#11342c', win: '#e9f0c4' },
  poente: { sky: ['#f4b072', '#d97f63', '#6d6f80'], sun: '#ffe0a3', far: '#9a7a78', mid: '#56605f', near: '#28453f', front: '#122c27', win: '#f9cf83' },
  noite: { sky: ['#4a7c82', '#2c5561', '#1b3743'], sun: '#eef3d5', far: '#2c5a5c', mid: '#214748', near: '#163634', front: '#0b2421', win: '#f3cc5c' },
}
export type Light = keyof typeof LIGHT
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)
export const lightFor = (seed: string) => (Object.keys(LIGHT) as Light[])[hash(seed) % 4]

export function Ruins({ seed = 'mesa', light, className = '' }: { seed?: string; light?: Light; className?: string }) {
  const c = LIGHT[light ?? lightFor(seed)]
  const art = useMemo(() => {
    let s = hash(seed) || 1
    const r = (a = 1, b = 0) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return b + (s / 2 ** 32) * (a - b) }
    const layer = (base: number, hMin: number, hMax: number, wMin: number, wMax: number, wins: boolean) => {
      let path = '', leaves = '', lights = '', dark = '', vines = ''
      for (let x = -40; x < 1640;) {
        const w = r(wMax, wMin), h = r(hMax, hMin), top = base - h, step = w / 5
        const broken = Array.from({ length: 4 }, (_, i) => `L${(x + step * (i + 1)).toFixed(0)} ${(top + r(h * 0.16)).toFixed(0)}`).join('')
        path += `M${x.toFixed(0)} 900V${top.toFixed(0)}${broken}L${(x + w).toFixed(0)} ${(top + r(20)).toFixed(0)}V900Z`
        if (wins) for (let wy = top + h * 0.2; wy < base - 20; wy += 34) for (let wx = x + 14; wx < x + w - 18; wx += 26) {
          const k = r(); if (k < 0.5) dark += `M${wx.toFixed(0)} ${wy.toFixed(0)}h12v17h-12z`; else if (k > 0.985) lights += `M${wx.toFixed(0)} ${wy.toFixed(0)}h12v17h-12z`
        }
        // Copas no telhado e cipós pela fachada
        for (let i = 0, n = w / 26; i < n; i++) if (r() < 0.72) { const q = r(24, 9), cx = x + r(w), cy = top + r(16); leaves += `M${(cx - q).toFixed(0)} ${cy.toFixed(0)}a${q.toFixed(0)} ${(q * 0.8).toFixed(0)} 0 1 0 ${(q * 2).toFixed(0)} 0a${q.toFixed(0)} ${(q * 0.8).toFixed(0)} 0 1 0 ${(-q * 2).toFixed(0)} 0` }
        for (let i = 0; i < 3; i++) { const vx = x + r(w), len = r(h * 0.6, 30); vines += `M${vx.toFixed(0)} ${top.toFixed(0)}q${r(14, -14).toFixed(0)} ${(len / 2).toFixed(0)} ${r(8, -8).toFixed(0)} ${len.toFixed(0)}` }
        x += w + r(26, -6)
      }
      return { path, leaves, lights, dark, vines }
    }
    const canopy = (y: number, q0: number, q1: number) => { let d = ''; for (let x = -60; x < 1680; x += r(q1 * 1.1, q0 * 0.7)) { const q = r(q1, q0); d += `M${(x - q).toFixed(0)} 900V${y.toFixed(0)}a${q.toFixed(0)} ${(q * r(1, 0.6)).toFixed(0)} 0 0 1 ${(q * 2).toFixed(0)} 0V900Z` } return d }
    const fern = (x: number, y: number, len: number, lean: number) => { let d = ''; for (let i = 0; i < 13; i++) { const t = i / 13, px = x + lean * t * t, py = y - len * t, l = (1 - t) * len * 0.34; d += `M${px.toFixed(0)} ${py.toFixed(0)}q${(l * 0.6).toFixed(0)} ${(-l * 0.5).toFixed(0)} ${l.toFixed(0)} ${(-l * 0.1).toFixed(0)}q${(-l * 0.5).toFixed(0)} ${(l * 0.3).toFixed(0)} ${(-l).toFixed(0)} ${(l * 0.1).toFixed(0)}M${px.toFixed(0)} ${py.toFixed(0)}q${(-l * 0.6).toFixed(0)} ${(-l * 0.5).toFixed(0)} ${(-l).toFixed(0)} ${(-l * 0.1).toFixed(0)}q${(l * 0.5).toFixed(0)} ${(l * 0.3).toFixed(0)} ${l.toFixed(0)} ${(l * 0.1).toFixed(0)}` } return d }
    return {
      far: layer(700, 120, 400, 60, 130, false), mid: layer(760, 110, 380, 90, 170, true), near: layer(840, 70, 270, 130, 230, true),
      trees: canopy(770, 40, 95), front: canopy(850, 40, 90), ferns: Array.from({ length: 9 }, () => fern(r(1600), 905, r(210, 110), r(120, -120))).join(''),
      sunX: r(800, 600), tower: r(1010, 860), id: `r${hash(seed)}`,
      birds: Array.from({ length: 7 }, (_, i) => { const x = 700 + i * 34 + r(24), y = 190 + r(70); return `M${x.toFixed(0)} ${y.toFixed(0)}q8-9 12 0q6-9 13-2` }).join(''),
    }
  }, [seed])
  const L = ({ l, fill, deep }: { l: typeof art.far; fill: string; deep: string }) => <><path d={l.path} fill={fill} /><path d={l.dark} fill={deep} opacity=".45" /><path d={l.lights} fill={c.win} /><path d={l.vines} stroke={deep} strokeWidth="5" fill="none" opacity=".55" /><path d={l.leaves} fill={fill} /></>
  const tx = art.tower
  return (
    <svg className={`ruins ${className}`} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs><linearGradient id={art.id} x1="0" y1="1" x2="0" y2="0"><stop offset=".15" stopColor={c.sky[0]} /><stop offset=".5" stopColor={c.sky[1]} /><stop offset="1" stopColor={c.sky[2]} /></linearGradient></defs>
      <path d="M0 0h1600v900H0z" fill={`url(#${art.id})`} />
      <circle cx={art.sunX} cy="400" r="92" fill={c.sun} /><circle cx={art.sunX} cy="400" r="160" fill={c.sun} opacity=".25" />
      <path d={art.birds} stroke={c.near} strokeWidth="3" fill="none" strokeLinecap="round" />
      <L l={art.far} fill={c.far} deep={c.mid} />
      <g stroke={c.mid} strokeWidth="5" fill="none"><path d={`M${tx - 34} 700L${tx} 250L${tx + 34} 700M${tx - 28} 620l50-70M${tx + 28} 620l-50-70M${tx - 21} 530l37-60M${tx + 21} 530l-37-60M${tx} 250v-50M${tx - 18} 300h36`} /></g>
      <circle className="beacon" cx={tx} cy="198" r="7" fill="#e2674a" />
      <L l={art.mid} fill={c.mid} deep={c.near} /><path d={art.trees} fill={c.mid} opacity=".6" />
      <L l={art.near} fill={c.near} deep={c.front} /><path d={art.front} fill={c.front} /><path d={art.ferns} fill={c.front} stroke={c.front} strokeWidth="3" />
    </svg>)
}
