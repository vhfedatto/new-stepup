import { CaretLeft, CaretRight, ClockCounterClockwise, Funnel } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../services/api'
import { HistoryFilter, HistoryPage } from '../services/history'
import { WorkoutOrigin } from '../services/workouts'
import { formatDateTime, formatVolume, plural } from '../utils/format'
import StateMessage from './StateMessage'

type Props = {
  load: (filter: HistoryFilter) => Promise<HistoryPage>
  /** Link do detalhe de uma sessão detalhada. */
  detailHref: (executionId: number) => string
  /** Texto do estado vazio sem filtros. */
  emptyText: string
}

const PAGE_SIZE = 20

/**
 * v0.1.2 — histórico completo e paginado (aluno e personal autorizado). Filtros: período, exercício, treino e
 * origem. Cada linha mostra só o que foi registrado; conclusões antigas sem detalhe aparecem como tal.
 */
export default function HistoryView({ load, detailHref, emptyText }: Props) {
  const [filter, setFilter] = useState<HistoryFilter>({ page: 0, size: PAGE_SIZE })
  const [data, setData] = useState<HistoryPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    load(filter)
      .then(page => { if (active) setData(page) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o histórico.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filter, attempt, load])

  const set = (patch: HistoryFilter) => setFilter(current => ({ ...current, ...patch, page: patch.page ?? 0 }))
  const filtered = Boolean(filter.from || filter.to || filter.exerciseId || filter.workoutId || filter.origin)

  return <div className="history-view">
    <details className="history-filters" open={filtered}>
      <summary><Funnel size={16} weight="bold" aria-hidden="true" />Filtros{filtered ? ' (ativos)' : ''}</summary>
      <div className="history-filter-grid">
        <label>De<input type="date" value={filter.from ?? ''} onChange={e => set({ from: e.target.value || undefined })} /></label>
        <label>Até<input type="date" value={filter.to ?? ''} onChange={e => set({ to: e.target.value || undefined })} /></label>
        <label>Exercício
          <select value={filter.exerciseId ?? ''} onChange={e => set({ exerciseId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Todos</option>
            {data?.filters.exercises.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label>Treino
          <select value={filter.workoutId ?? ''} onChange={e => set({ workoutId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Todos</option>
            {data?.filters.workouts.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label>Origem
          <select value={filter.origin ?? ''} onChange={e => set({ origin: (e.target.value || undefined) as WorkoutOrigin | undefined })}>
            <option value="">Todas</option>
            <option value="INDEPENDENT">Meus treinos</option>
            <option value="PRESCRIBED">Prescritos</option>
          </select>
        </label>
        {filtered && <button type="button" className="clear-filters" onClick={() => setFilter({ page: 0, size: PAGE_SIZE })}>Limpar filtros</button>}
      </div>
    </details>

    {loading && !data && <StateMessage kind="loading" rows={3} />}
    {error && <StateMessage kind="error" text={error} onRetry={() => setAttempt(value => value + 1)} />}
    {!error && data && data.items.length === 0 && <StateMessage kind="empty" icon={<ClockCounterClockwise size={26} weight="duotone" />}
      title={filtered ? 'Nada com estes filtros' : 'Nenhuma sessão registrada'} text={filtered ? 'Ajuste ou limpe os filtros.' : emptyText} />}

    {data?.scope === 'OWN_PRESCRIPTIONS' && <p className="notice-inline">Mostrando só as sessões dos treinos que você prescreveu. O aluno não compartilhou o histórico completo.</p>}
    {!error && data && data.items.length > 0 && <>
      <p className="field-hint" aria-live="polite">{plural(data.totalItems, 'sessão', 'sessões')}{filtered ? ' com estes filtros' : ''}</p>
      <ol className="history-list" aria-busy={loading}>
        {data.items.map(item => {
          const author = item.origin === 'INDEPENDENT' ? 'Meu treino' : item.otherProfessional ? 'Prescrito por outro profissional' : `Prescrito${item.authorName ? ` por ${item.authorName}` : ''}`
          const body = <>
            <span className="history-when">{formatDateTime(item.completedAt)}</span>
            <strong>{item.workoutName}</strong>
            <small className={`origin-badge ${item.origin === 'INDEPENDENT' ? 'independent' : 'prescribed'}`}>{author}</small>
            {item.detailed
              ? <span className="history-stats">
                  <span>{item.exercisesDone} de {item.exercisesTotal} exercícios{item.exercisesSkipped ? ` · ${item.exercisesSkipped} pulado${item.exercisesSkipped > 1 ? 's' : ''}` : ''}</span>
                  <span>{plural(item.sets ?? 0, 'série')} · {item.reps} reps</span>
                  <span>Volume {formatVolume(item.volumeKg)}</span>
                </span>
              : <span className="history-stats"><span>Concluído sem registro por exercício (versão antiga)</span></span>}
          </>
          return <li key={item.sessionId}>
            {item.detailed && item.executionId
              ? <Link className="history-item" to={detailHref(item.executionId)}>{body}<CaretRight size={16} weight="bold" aria-hidden="true" /></Link>
              : <div className="history-item">{body}</div>}
          </li>
        })}
      </ol>
      {data.totalPages > 1 && <nav className="pager" aria-label="Páginas do histórico">
        <button type="button" className="button secondary small" onClick={() => set({ page: data.page - 1 })} disabled={data.page === 0 || loading}><CaretLeft size={15} weight="bold" />Anterior</button>
        <span>Página {data.page + 1} de {data.totalPages}</span>
        <button type="button" className="button secondary small" onClick={() => set({ page: data.page + 1 })} disabled={data.page + 1 >= data.totalPages || loading}>Próxima<CaretRight size={15} weight="bold" /></button>
      </nav>}
    </>}
  </div>
}
