import { useId } from 'react'

/**
 * Marca StepUp: degraus que sobem até um ponto de chegada (evolução + movimento).
 * As cores vêm do tema ativo (--brand-1..3 e --brand-goal).
 */
export default function BrandMark({ size = 30 }: { size?: number }) {
  const gradient = useId()
  return <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={gradient} x1="0" y1="32" x2="32" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" style={{ stopColor: 'var(--brand-1)' }} />
        <stop offset=".6" style={{ stopColor: 'var(--brand-2)' }} />
        <stop offset="1" style={{ stopColor: 'var(--brand-3)' }} />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="9" fill={`url(#${gradient})`} />
    <path className="brand-mark-steps" d="M6.5 24.5H11.5V19.5H16.5V14.5H21.5V11" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <circle className="brand-mark-goal" cx="24.6" cy="7.9" r="2.7" style={{ fill: 'var(--brand-goal)' }} />
  </svg>
}
