import { Moon, Sun } from 'lucide-react'
import { useTheme } from './theme.ts'
export function ThemeButton() {
  const [, set] = useTheme()
  const light = document.documentElement.dataset.theme === 'claro'
  const label = light ? 'Usar tema escuro' : 'Usar tema claro'
  return <button type="button" className="icon theme" aria-label={label} title={label} onClick={() => set(light ? 'escuro' : 'claro')}>{light ? <Moon size={18} /> : <Sun size={18} />}</button>
}
