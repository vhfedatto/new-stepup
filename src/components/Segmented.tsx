import { CSSProperties } from 'react'

type Option<V extends string> = { value: V; label: string; count?: number }

/** Filtro segmentado: o indicador desliza até a opção escolhida (continuidade espacial). */
export default function Segmented<V extends string>({ options, value, onChange, label }: { options: Option<V>[]; value: V; onChange: (value: V) => void; label: string }) {
  const index = Math.max(0, options.findIndex(option => option.value === value))
  return <div className="segmented" role="group" aria-label={label} style={{ '--count': options.length, '--index': index } as CSSProperties}>
    <span className="segmented-indicator" aria-hidden="true" />
    {options.map(option => <button key={option.value} type="button" className={`segmented-option${option.value === value ? ' active' : ''}`} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
      {option.label}{option.count !== undefined && <span className="segmented-count">{option.count}</span>}
    </button>)}
  </div>
}
