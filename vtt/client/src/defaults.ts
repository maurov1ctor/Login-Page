import type { Scene, Token } from '../../shared/types.ts'
export const blankSceneData = (name: string, order: number): Scene => ({
  name, bg: null, color: '#55595c', width: 2100, height: 1400,
  grid: { type: 'square', size: 70, offX: 0, offY: 0, visible: true },
  cellDist: 1.5, cellUnit: 'm', snap: true, fog: { enabled: false, shapes: [] }, vision: false, walls: [], order,
})
const COLORS = ['#d9a441', '#9fc46a', '#8ea6dc', '#e2674a', '#c9b38a', '#7fc0ad', '#b9a0cf']
export const blankToken = (sceneId: string, name: string, x: number, y: number): Token => ({
  sceneId, name: name.slice(0, 80), img: null, color: COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length],
  x, y, size: 1, rotation: 0, hidden: false, sheetId: null, owners: [], vision: 0, status: [],
})
