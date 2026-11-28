import { ReactNode } from 'react'

export type HeroStat = { icon: ReactNode; value: ReactNode; label: string }

/**
 * Cabeçalho do treino (aluno e personal): faixa da marca com nome, contexto e resumo.
 * Recebe o card clicado na lista via view-transition-name "workout-hero" (ver MorphLink).
 */
export default function WorkoutHero({ name, eyebrow = 'Treino', status, children, stats }: { name: string; eyebrow?: string; status?: ReactNode; children?: ReactNode; stats?: HeroStat[] }) {
  return <header className="workout-hero-card">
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
