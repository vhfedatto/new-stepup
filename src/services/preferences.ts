/**
 * Preferências visuais guardadas só no navegador (localStorage). Não há backend de preferências.
 * index.html aplica o tema antes do primeiro paint para não piscar o tema errado.
 */
export type ThemeId = 'stepup' | 'classic'
export type MotionPreference = 'system' | 'reduced'

export const THEMES: { id: ThemeId; name: string; description: string; themeColor: string }[] = [
  { id: 'stepup', name: 'StepUp', description: 'Vinho e vermelho, com verde de apoio', themeColor: '#450716' },
  { id: 'classic', name: 'Classic Green', description: 'O verde original do StepUp', themeColor: '#f6f8f6' },
]

const THEME_KEY = 'stepup.theme'
const MOTION_KEY = 'stepup.motion'
export const DEFAULT_THEME: ThemeId = 'stepup'

function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* modo privado: vale só nesta visita */ }
}

export function getTheme(): ThemeId {
  const stored = read(THEME_KEY)
  return THEMES.some(theme => theme.id === stored) ? stored as ThemeId : DEFAULT_THEME
}

export function getMotion(): MotionPreference {
  return read(MOTION_KEY) === 'reduced' ? 'reduced' : 'system'
}

export function applyPreferences(theme: ThemeId = getTheme(), motion: MotionPreference = getMotion()) {
  const root = document.documentElement
  root.dataset.theme = theme
  root.dataset.motion = motion
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find(t => t.id === theme)?.themeColor ?? '#450716')
}

export function setTheme(theme: ThemeId) {
  write(THEME_KEY, theme)
  applyPreferences(theme)
}

export function setMotion(motion: MotionPreference) {
  write(MOTION_KEY, motion)
  applyPreferences(undefined, motion)
}

/** Animações desligadas pelo sistema operacional ou pela preferência do StepUp. */
export function prefersReducedMotion() {
  return getMotion() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
