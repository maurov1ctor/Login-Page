import type { ReactNode } from 'react'
import type { SymbolDef } from '../../shared/systems/types.ts'

// Desenhos próprios; não são os ícones do livro.
const SHAPES: Record<string, ReactNode> = {
  S: <><circle cx="12" cy="13.6" r="7.4" /><path d="M8 6.4a4 3.6 0 0 1 8 0z" /><path d="M9.6 3.8 8 1.8M14.4 3.8 16 1.8" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    <g fill="var(--furo)"><path d="M11.4 6.4h1.2V21h-1.2z" /><circle cx="8.3" cy="11.4" r="1.4" /><circle cx="15.7" cy="11.4" r="1.4" /><circle cx="8.8" cy="16.4" r="1.4" /><circle cx="15.2" cy="16.4" r="1.4" /></g></>,
  A: <><path d="M8.4 11.2C5 10 3.6 7 3.8 3M5 7.4C3 7 2 5.8 1.8 4M6.6 9.6C7.4 7.6 7.4 5.8 6.8 3.6M15.6 11.2c3.4-1.2 4.8-4.2 4.6-8.2M19 7.4c2-.4 3-1.6 3.2-3.4M17.4 9.6c-.8-2-.8-3.8-.2-6" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    <path d="M8 10.6h8l3.4 1.2-3 2.4-1.6 5.6a2.9 2.9 0 0 1-5.6 0l-1.6-5.6-3-2.4z" /><g fill="var(--furo)"><circle cx="9.8" cy="14" r=".9" /><circle cx="14.2" cy="14" r=".9" /><path d="M11 19.4h2l-1 1.3z" /></g></>,
  P: <><path d="M4 2.6 8.4 5a9 9 0 0 1 7.2 0L20 2.6v11.2A8 8 0 0 1 12 22a8 8 0 0 1-8-8.2z" /><g fill="var(--furo)"><circle cx="8.4" cy="10.2" r="3" /><circle cx="15.6" cy="10.2" r="3" /><path d="m10.8 13 1.2 3 1.2-3z" /></g><circle cx="8.4" cy="10.2" r="1.3" /><circle cx="15.6" cy="10.2" r="1.3" /></>,
}
export function Glyph({ k, size = 18, color, title }: { k: string; size?: number; color?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ color }} fill="currentColor" role={title ? 'img' : undefined} aria-label={title} aria-hidden={!title}>
      {SHAPES[k] ?? <text x="12" y="17" textAnchor="middle" fontSize="15" fontWeight="700">{k}</text>}
    </svg>
  )
}

const DIE: Record<string, string> = {
  d4: 'M32 5 60 56H4z', d6: 'M12 6h40a6 6 0 0 1 6 6v40a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V12a6 6 0 0 1 6-6z',
  d8: 'M32 3 59 32 32 61 5 32z', d10: 'M32 3 61 27 53 47 32 61 11 47 3 27z', d12: 'M32 3 52 10 62 27v17L50 58 32 62 14 58 2 44V27L12 10z',
  d20: 'M32 2 58 17v30L32 62 6 47V17z',
}
const LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-10, 0], [10, 0]], 3: [[0, -9], [-10, 9], [10, 9]], 4: [[-9.5, -9.5], [9.5, -9.5], [-9.5, 9.5], [9.5, 9.5]],
}
/** Um dado com seus símbolos ou seu número. */
export function Die({ die, face, value, symbols, size = 56 }: { die: string; face?: string; value?: number; symbols?: SymbolDef[]; size?: number }) {
  const keys = [...(face ?? '')]
  const g = [36, 36, 23, 19, 18][keys.length] ?? 13
  const pos = LAYOUT[keys.length] ?? keys.map((_, i) => [((i % 3) - 1) * 14, (Math.floor(i / 3) - 0.5) * 14] as [number, number])
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={`die ${die}`} aria-hidden>
      <path d={DIE[die] ?? DIE.d20} className="die-body" />
      {face === undefined
        ? <text x="32" y="33" className="die-num" dominantBaseline="central" textAnchor="middle">{value}</text>
        : keys.map((k, i) => (
          <svg key={i} x={32 + pos[i][0] - g / 2} y={32 + pos[i][1] - g / 2} width={g} height={g} viewBox="0 0 24 24"
            style={{ color: symbols?.find(s => s.key === k)?.color }} fill="currentColor">{SHAPES[k] ?? <text x="12" y="18" textAnchor="middle" fontSize="18">{k}</text>}</svg>
        ))}
    </svg>
  )
}
