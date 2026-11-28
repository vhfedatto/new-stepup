import { CSSProperties, ReactNode } from 'react'

export type HeroStat = { icon: ReactNode; value: ReactNode; label: string }

/**
 * Cabeçalho do treino (aluno e personal): faixa da marca com nome, contexto e resumo.
 * Só a visão do aluno informa `morphName`: o card do aluno e este cabeçalho têm estrutura compatível
 * (ver MorphLink). Na visão do personal não há nome de transição compartilhado.
 */
export default function WorkoutHero({ name, eyebrow = 'Treino', status, children, stats, morphName }: { name: string; eyebrow?: string; status?: ReactNode; children?: ReactNode; stats?: HeroStat[]; morphName?: string }) {
  return <header className="workout-hero-card" style={morphName ? { viewTransitionName: morphName } as CSSProperties : undefined}>
    <svg className="hero-steps" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <path d="M10 112H48V84H86V56H124V28" />
      <circle cx="142" cy="16" r="9" />
    </svg>
    <div className="hero-top">
      <span className="hero-eyebrow">{eyebrow}</span>
      {status}
    </div>
    <h1>{name}</h1>
    {children}
    {stats && stats.length > 0 && <dl className="hero-stats">
      {stats.map(stat => <div key={stat.label}>
        <dt>{stat.icon}<span>{stat.label}</span></dt>
        <dd>{stat.value}</dd>
      </div>)}
    </dl>}
  </header>
}
