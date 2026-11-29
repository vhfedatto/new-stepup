import { ReactNode, useId } from 'react'

type Option<T extends string | number> = { value: T; label: string; hint?: string }

type Common = { legend: string; hint?: ReactNode; required?: boolean; error?: string; disabled?: boolean }

/**
 * Pergunta de escolha única em "chips" (inputs nativos de rádio: teclado e leitores de tela funcionam).
 * Tocar de novo na opção marcada desmarca: toda pergunta é opcional no rascunho.
 */
export function SingleChoice<T extends string | number>({ legend, hint, required, error, disabled, options, value, onChange, columns }: Common & {
  options: Option<T>[]; value: T | null | undefined; onChange: (value: T | null) => void; columns?: 'auto' | 'wide'
}) {
  const name = useId()
  return <fieldset className="choice-group" aria-invalid={error ? true : undefined}>
    <legend>{legend}{required && <span className="choice-required"> · necessária para concluir</span>}</legend>
    {hint && <p className="choice-hint">{hint}</p>}
    <div className={`choice-options${columns === 'wide' ? ' wide' : ''}`}>
      {options.map(option => {
        const checked = value === option.value
        return <label key={String(option.value)} className={`choice${checked ? ' selected' : ''}`}>
          <input type="radio" name={name} checked={checked} disabled={disabled}
            onChange={() => onChange(option.value)}
            onClick={() => { if (checked) onChange(null) }} />
          <span>{option.label}{option.hint && <small>{option.hint}</small>}</span>
        </label>
      })}
    </div>
    {error && <small className="field-error" role="alert">{error}</small>}
  </fieldset>
}

/** Múltipla escolha (checkboxes nativos). */
export function MultiChoice<T extends string>({ legend, hint, disabled, options, value, onChange }: Common & {
  options: Option<T>[]; value: T[] | null | undefined; onChange: (value: T[]) => void
}) {
  const selected = new Set(value ?? [])
  return <fieldset className="choice-group">
    <legend>{legend}</legend>
    {hint && <p className="choice-hint">{hint}</p>}
    <div className="choice-options">
      {options.map(option => {
        const checked = selected.has(option.value)
        return <label key={option.value} className={`choice${checked ? ' selected' : ''}`}>
          <input type="checkbox" checked={checked} disabled={disabled}
            onChange={() => onChange(checked ? [...selected].filter(item => item !== option.value) : [...selected, option.value])} />
          <span>{option.label}</span>
        </label>
      })}
    </div>
  </fieldset>
}

/** Campo de texto opcional com contador discreto (limites iguais aos da API). */
export function TextAnswer({ label, hint, value, onChange, max, rows = 2, disabled, placeholder }: {
  label: string; hint?: string; value: string | null | undefined; onChange: (value: string) => void; max: number; rows?: number; disabled?: boolean; placeholder?: string
}) {
  const id = useId()
  const text = value ?? ''
  return <div className="field text-answer">
    <label htmlFor={id}>{label} <span className="optional">opcional</span></label>
    {rows <= 1
      ? <input id={id} value={text} maxLength={max} onChange={event => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} aria-describedby={hint ? `${id}-hint` : undefined} />
      : <textarea id={id} value={text} maxLength={max} rows={rows} onChange={event => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} aria-describedby={hint ? `${id}-hint` : undefined} />}
    <small className="field-hint" id={hint ? `${id}-hint` : undefined}>
      {hint}{text.length > max * 0.8 && <span className="char-count"> {text.length}/{max}</span>}
    </small>
  </div>
}
