import { MagnifyingGlass, X } from '@phosphor-icons/react'

type Props = { value: string; onChange: (value: string) => void; label: string; placeholder: string }

/** Busca local nas listas (sem chamada à API). */
export default function SearchField({ value, onChange, label, placeholder }: Props) {
  return <div className="search-field">
    <MagnifyingGlass size={18} aria-hidden="true" />
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} autoComplete="off" />
    {value && <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Limpar busca"><X size={16} weight="bold" /></button>}
  </div>
}

/** Comparação sem acento e sem caixa: "agachamento" encontra "Agachamento Búlgaro". */
export function matches(query: string, ...fields: (string | null | undefined)[]) {
  const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const q = normalize(query.trim())
  return !q || fields.some(field => field && normalize(field).includes(q))
}
