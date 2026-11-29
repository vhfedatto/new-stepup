import { ArrowsDownUp, Barbell, Chair, Gear, HandFist, HandGrabbing, Heartbeat, PersonArmsSpread, PersonSimpleBike, PersonSimpleRun, PersonSimpleTaiChi, PersonSimpleWalk, SneakerMove, Stairs, Target } from '@phosphor-icons/react'
import { ReactNode } from 'react'

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Ícone e tom por grupo muscular (palavras-chave do texto livre cadastrado pelo personal). */
const CATEGORIES: { keys: string[]; icon: (size: number) => ReactNode; tone: number }[] = [
  { keys: ['perna', 'inferior', 'gluteo', 'quadricep', 'posterior', 'panturrilha', 'coxa'], icon: s => <SneakerMove size={s} weight="duotone" />, tone: 1 },
  { keys: ['peito', 'peitoral', 'superior'], icon: s => <Barbell size={s} weight="duotone" />, tone: 2 },
  { keys: ['costa', 'dorsal', 'lombar', 'trapezio'], icon: s => <HandGrabbing size={s} weight="duotone" />, tone: 3 },
  { keys: ['braco', 'bicep', 'tricep', 'antebraco'], icon: s => <HandFist size={s} weight="duotone" />, tone: 4 },
  { keys: ['ombro', 'deltoide'], icon: s => <PersonArmsSpread size={s} weight="duotone" />, tone: 7 },
  { keys: ['abdom', 'core', 'abs'], icon: s => <Target size={s} weight="duotone" />, tone: 5 },
  { keys: ['cardio', 'aerob', 'corrida', 'hiit'], icon: s => <Heartbeat size={s} weight="duotone" />, tone: 6 },
  { keys: ['funcional', 'mobilidade', 'alongamento'], icon: s => <PersonSimpleRun size={s} weight="duotone" />, tone: 6 },
]

export function categoryOf(muscleGroup: string | null | undefined) {
  const text = normalize(muscleGroup ?? '')
  const match = text ? CATEGORIES.find(category => category.keys.some(key => text.includes(key))) : undefined
  return {
    icon: match?.icon ?? ((s: number) => <Barbell size={s} weight="duotone" />),
    tone: match?.tone ?? 0,
  }
}

/** Ícone do equipamento (metadado local do catálogo). */
export function equipmentIcon(equipment: string | undefined, size = 14, weight: 'bold' | 'duotone' = 'bold'): ReactNode {
  switch (normalize(equipment ?? '')) {
    case 'barra':
    case 'halteres': return <Barbell size={size} weight={weight} />
    case 'polia': return <ArrowsDownUp size={size} weight={weight} />
    case 'maquina': return <Gear size={size} weight={weight} />
    case 'barra fixa': return <HandGrabbing size={size} weight={weight} />
    case 'banco': return <Chair size={size} weight={weight} />
    case 'peso corporal': return <PersonSimpleTaiChi size={size} weight={weight} />
    // v1.1.1: equipamentos de cardio do catálogo ampliado
    case 'esteira': return <PersonSimpleRun size={size} weight={weight} />
    case 'bicicleta ergometrica': return <PersonSimpleBike size={size} weight={weight} />
    case 'eliptico': return <PersonSimpleWalk size={size} weight={weight} />
    case 'step': return <Stairs size={size} weight={weight} />
    default: return null
  }
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", ou a data. */
export function timeAgo(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime())
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.round(hours / 24)
  if (days === 1) return 'ontem'
  if (days < 7) return `há ${days} dias`
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(iso))
}
