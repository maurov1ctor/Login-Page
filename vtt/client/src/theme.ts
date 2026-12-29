import { useState } from 'react'
export type Theme = 'sistema' | 'claro' | 'escuro'
const os = matchMedia('(prefers-color-scheme: light)')
const read = (): Theme => { const t = localStorage.getItem('mesa-tema'); return t === 'claro' || t === 'escuro' ? t : 'sistema' }
export function applyTheme() {
  const t = read()
  const light = t === 'claro' || (t === 'sistema' && os.matches)
  document.documentElement.dataset.theme = light ? 'claro' : 'escuro'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#fafafa' : '#242628')
}
os.addEventListener('change', applyTheme)
export function useTheme() {
  const [theme, set] = useState(read)
  return [theme, (t: Theme) => { localStorage.setItem('mesa-tema', t); applyTheme(); set(t) }] as const
}
