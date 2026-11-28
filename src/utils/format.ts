const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

export function formatDateTime(iso: string) {
  return dateTime.format(new Date(iso))
}

export function formatDate(iso: string) {
  return date.format(new Date(iso))
}

/** "Concluído 3x · último em 28/09/2026 13:40" ou "Ainda não concluído". */
export function completionLabel(count: number, lastCompletedAt: string | null) {
  if (!count || !lastCompletedAt) return 'Ainda não concluído'
  return `Concluído ${count}x · último em ${formatDateTime(lastCompletedAt)}`
}

/** "1 treino" / "3 treinos". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

/** Descanso curto para os cards: "45s", "1min 30s", "Livre". */
export function formatRestShort(seconds: number | null) {
  if (seconds === null || seconds === undefined) return 'Livre'
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}min${rest ? ` ${rest}s` : ''}`
}

export function formatRest(seconds: number | null) {
  if (seconds === null || seconds === undefined) return 'Descanso livre'
  if (seconds < 60) return `${seconds}s de descanso`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}min${rest ? ` ${rest}s` : ''} de descanso`
}
