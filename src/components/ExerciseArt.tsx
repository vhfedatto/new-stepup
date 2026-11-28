import { categoryOf, equipmentIcon } from '../utils/visual'

/** Variação estável do fundo a partir do nome (mesma arte sempre para o mesmo exercício). */
function variantOf(seed: string) {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 3
}

/**
 * Miniatura gráfica do exercício: tom do grupo muscular + ícone do equipamento (ou do grupo)
 * sobre os degraus da marca. É um placeholder deliberado: não há imagens de execução confiáveis
 * e licenciadas, e uma foto errada poderia induzir execução inadequada.
 */
export default function ExerciseArt({ muscleGroup, equipment, seed = '', size = 'sm', className = '' }: { muscleGroup: string | null; equipment?: string; seed?: string; size?: 'sm' | 'lg'; className?: string }) {
  const category = categoryOf(muscleGroup)
  const iconSize = size === 'lg' ? 46 : 30
  const icon = equipmentIcon(equipment, iconSize, 'duotone') ?? category.icon(iconSize)
  return <span className={`exercise-art exercise-art-${size} tone-${category.tone} art-v${variantOf(seed)} ${className}`.trim()} aria-hidden="true">
    <svg viewBox="0 0 120 80" className="exercise-art-bg" focusable="false" preserveAspectRatio="xMidYMid slice">
      <circle cx="98" cy="14" r="26" />
      <path d="M4 76H34V58H64V40H94V22" />
    </svg>
    <span className="exercise-art-group">{category.icon(size === 'lg' ? 18 : 14)}</span>
    <span className="exercise-art-icon">{icon}</span>
  </span>
}
