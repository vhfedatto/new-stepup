import { ReactNode } from 'react'

/**
 * Troca de ícone com crossfade + blur no mesmo lugar (ex.: haltere → check ao concluir).
 * Todos os estados ficam montados e sobrepostos; só o ativo fica nítido e visível.
 */
export default function SwapIcon<K extends string>({ active, icons, className = '' }: { active: K; icons: Record<K, ReactNode>; className?: string }) {
  return <span className={`swap-icon ${className}`.trim()} aria-hidden="true">
    {(Object.keys(icons) as K[]).map(key => <span key={key} className="swap-icon-layer" data-active={key === active}>{icons[key]}</span>)}
  </span>
}
