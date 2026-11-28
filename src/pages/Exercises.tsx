import { Barbell, DotsThree, FunnelSimple, Info, MagnifyingGlass, PencilSimple, Plus, Star, Trash } from '@phosphor-icons/react'
import { CSSProperties, MouseEvent, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import ExerciseArt from '../components/ExerciseArt'
import ExerciseDrawer from '../components/ExerciseDrawer'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import { closeMenuOf } from '../components/menu'
import PageHeader from '../components/PageHeader'
import SearchField, { matches } from '../components/SearchField'
import StateMessage from '../components/StateMessage'
import SwapIcon from '../components/SwapIcon'
import { errorMessage } from '../services/api'
import { catalogFor, EQUIPMENT, getHideTestRecords, GROUP_ORDER, HIDE_TEST_RECORDS_AVAILABLE, looksLikeTestRecord, recentExerciseIds, setHideTestRecords } from '../services/exerciseCatalog'
import { deleteExercise, Exercise, listExercises } from '../services/exercises'
import { favoritesAvailable, getFavorites, saveFavorites } from '../services/favorites'
import { prefersReducedMotion } from '../services/preferences'
import { categoryOf, equipmentIcon } from '../utils/visual'

const groupKey = (exercise: Exercise) => exercise.muscleGroup?.trim().toLowerCase() ?? ''

function groupRank(label: string) {
  const index = GROUP_ORDER.findIndex(group => group.toLowerCase() === label.toLowerCase())
  return index === -1 ? GROUP_ORDER.length : index
}

/** Biblioteca de exercícios do personal (STEP-11): grupos, busca, filtros, favoritos locais e detalhe. */
export default function Exercises() {
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [equipment, setEquipment] = useState('')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [favorites, setFavorites] = useState<Set<number>>(() => getFavorites())
  const [hideTest, setHideTest] = useState(getHideTestRecords)
  const [selected, setSelected] = useState<Exercise | null>(null)
  const [feedback, setFeedback] = useRouteFeedback()
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const canFavorite = favoritesAvailable()

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    listExercises()
      .then(items => {
        if (!active) return
        setExercises(items)
        // A API é a fonte de verdade: favoritos locais de exercícios que não existem mais são descartados.
        setFavorites(current => {
          const ids = new Set(items.map(item => item.id))
          const kept = new Set([...current].filter(id => ids.has(id)))
          if (kept.size !== current.size) saveFavorites(kept)
          return kept
        })
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os exercícios.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  // Registros de teste (só em desenvolvimento) ficam fora da visão principal, exceto os que o usuário acabou de criar/editar.
  const recent = useMemo(() => recentExerciseIds(), [exercises])
  const testIds = useMemo(() => new Set(HIDE_TEST_RECORDS_AVAILABLE ? exercises.filter(looksLikeTestRecord).map(e => e.id) : []), [exercises])
  const hiddenTestCount = hideTest ? [...testIds].filter(id => !recent.has(id)).length : 0
  const library = hideTest ? exercises.filter(e => !testIds.has(e.id) || recent.has(e.id)) : exercises

  const groups = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const exercise of library) {
      const key = groupKey(exercise)
      if (!key) continue
      counts.set(key, { label: counts.get(key)?.label ?? exercise.muscleGroup!.trim(), count: (counts.get(key)?.count ?? 0) + 1 })
    }
    return [...counts.entries()].sort((a, b) => groupRank(a[1].label) - groupRank(b[1].label) || a[1].label.localeCompare(b[1].label, 'pt-BR'))
  }, [library])

  const equipmentInUse = EQUIPMENT.filter(item => library.some(exercise => catalogFor(exercise)?.equipment === item))
  const favoriteCount = library.filter(e => favorites.has(e.id)).length
  const filtersActive = Boolean(query || group || equipment || onlyFavorites)
  const visible = library.filter(exercise => {
    const meta = catalogFor(exercise)
    return matches(query, exercise.name, exercise.muscleGroup, exercise.description, meta?.equipment)
      && (!group || groupKey(exercise) === group)
      && (!equipment || meta?.equipment === equipment)
      && (!onlyFavorites || favorites.has(exercise.id))
  })

  // Sem filtros: seções por grupo muscular. Com filtros: grade única de resultados.
  const sections = filtersActive
    ? [{ key: 'results', label: '', items: visible }]
    : [...groups.map(([key, info]) => ({ key, label: info.label, items: visible.filter(e => groupKey(e) === key) })),
       { key: '', label: 'Sem grupo muscular', items: visible.filter(e => !groupKey(e)) }].filter(section => section.items.length > 0)

  function clearFilters() {
    setQuery('')
    setGroup('')
    setEquipment('')
    setOnlyFavorites(false)
  }

  function toggleFavorite(exercise: Exercise) {
    setFavorites(current => {
      const next = new Set(current)
      if (next.has(exercise.id)) next.delete(exercise.id)
      else next.add(exercise.id)
      saveFavorites(next)
      return next
    })
  }

  function toggleTestRecords() {
    setHideTestRecords(!hideTest)
    setHideTest(!hideTest)
  }

  /** Abre o detalhe "expandindo" a miniatura clicada até o painel (View Transitions, quando houver). */
  function openDetail(exercise: Exercise, source?: HTMLElement | null) {
    const art = source?.querySelector<HTMLElement>('.exercise-art')
    if (!art || typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
      setSelected(exercise)
      return
    }
    art.style.viewTransitionName = 'exercise-art'
    document.startViewTransition(() => {
      art.style.viewTransitionName = ''
      flushSync(() => setSelected(exercise))
    })
  }

  async function handleDelete(exercise: Exercise) {
    if (deletingId !== null) return
    const confirmed = await confirm({
      title: `Excluir ${exercise.name}?`,
      message: 'Ele sai da biblioteca, mas continua nos treinos que já o usam.',
      confirmLabel: 'Excluir exercício',
      tone: 'danger',
    })
    if (!confirmed) return
    setFeedback(null)
    setDeletingId(exercise.id)
    try {
      await deleteExercise(exercise.id)
      setExercises(current => current.filter(item => item.id !== exercise.id))
      setFeedback({ text: 'Exercício excluído.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o exercício. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  let tileIndex = 0

  return <section className="students-page exercise-library">
    <PageHeader title="Exercícios" action={<Link className="button add-student-button" to="/exercises/new" aria-label="Adicionar exercício"><Plus size={20} weight="bold" /><span>Adicionar exercício</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando exercícios..." rows={4} />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && exercises.length === 0 && <StateMessage kind="empty" icon={<Barbell size={26} weight="duotone" />} title="Biblioteca vazia" text="Cadastre exercícios para montar os treinos." action={<Link className="button" to="/exercises/new"><Plus size={19} weight="bold" />Adicionar exercício</Link>} />}

    {!loading && !error && exercises.length > 0 && <>
      <div className="library-toolbar">
        <SearchField value={query} onChange={setQuery} label="Buscar exercício" placeholder="Buscar por nome, grupo ou equipamento" />
        <div className="filter-chips" role="group" aria-label="Filtrar exercícios">
          {canFavorite && <button type="button" className={`filter-chip fav-chip${onlyFavorites ? ' active' : ''}`} aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(value => !value)}>
            <Star size={15} weight={onlyFavorites ? 'fill' : 'bold'} />Favoritos<span>{favoriteCount}</span>
          </button>}
          <button type="button" className={`filter-chip${group === '' ? ' active' : ''}`} aria-pressed={group === ''} onClick={() => setGroup('')}>Todos<span>{library.length}</span></button>
          {groups.map(([key, info]) => {
            const category = categoryOf(info.label)
            return <button key={key} type="button" className={`filter-chip tone-${category.tone}${group === key ? ' active' : ''}`} aria-pressed={group === key} onClick={() => setGroup(current => current === key ? '' : key)}>
              {category.icon(15)}{info.label}<span>{info.count}</span>
            </button>
          })}
        </div>
        <div className="library-meta">
          <span className="library-count" aria-live="polite">{visible.length} {visible.length === 1 ? 'exercício' : 'exercícios'}</span>
          {equipmentInUse.length > 0 && <label className="equipment-select">
            <FunnelSimple size={15} aria-hidden="true" />
            <select value={equipment} onChange={event => setEquipment(event.target.value)} aria-label="Filtrar por equipamento">
              <option value="">Equipamento</option>
              {equipmentInUse.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>}
          {filtersActive && <button type="button" className="clear-filters" onClick={clearFilters}>Limpar filtros</button>}
        </div>
        {HIDE_TEST_RECORDS_AVAILABLE && testIds.size > 0 && <button type="button" className="test-toggle" onClick={toggleTestRecords}>
          {hideTest ? `${hiddenTestCount} registros de teste ocultos · mostrar` : `Mostrando ${testIds.size} registros de teste · ocultar`}
          <small>(desenvolvimento)</small>
        </button>}
      </div>

      {visible.length === 0 && (onlyFavorites && !query && !group && !equipment
        ? <StateMessage kind="empty" icon={<Star size={26} weight="duotone" />} title="Nenhum favorito ainda" text="Toque na estrela de um exercício para guardá-lo aqui." action={<button className="button secondary" type="button" onClick={() => setOnlyFavorites(false)}>Ver todos</button>} />
        : <StateMessage kind="empty" icon={<MagnifyingGlass size={26} weight="duotone" />} title="Nada encontrado" text={query ? `Nenhum exercício para “${query}” com esses filtros.` : 'Nenhum exercício com esses filtros.'} action={<button className="button secondary" type="button" onClick={clearFilters}>Limpar filtros</button>} />)}

      {sections.map(section => {
        const category = categoryOf(section.label)
        return <section key={section.key || 'none'} className="library-section">
          {section.label && <header className="library-section-head">
            <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(18)}</span>
            <h2>{section.label}</h2>
            <span>{section.items.length}</span>
          </header>}
          <div className="exercise-tiles" role="list">
            {section.items.map(exercise => {
              const meta = catalogFor(exercise)
              const favorite = favorites.has(exercise.id)
              const isTest = testIds.has(exercise.id)
              const tone = categoryOf(exercise.muscleGroup).tone
              return <article className={`student-row exercise-tile tone-${tone}${deletingId === exercise.id ? ' is-busy' : ''}`} key={exercise.id} role="listitem" aria-busy={deletingId === exercise.id} style={{ '--i': Math.min(tileIndex++, 12) } as CSSProperties}>
                <button className="exercise-tile-open" type="button" aria-haspopup="dialog" onClick={(event: MouseEvent<HTMLButtonElement>) => openDetail(exercise, event.currentTarget)}>
                  <ExerciseArt muscleGroup={exercise.muscleGroup} equipment={meta?.equipment} seed={exercise.name} />
                  <span className="exercise-tile-copy">
                    <strong className="exercise-tile-name">{exercise.name}</strong>
                    <small>{meta ? <>{equipmentIcon(meta.equipment, 12)}{meta.equipment}</> : (exercise.muscleGroup ?? 'Sem grupo muscular')}</small>
                  </span>
                </button>
                {isTest && <span className="test-badge">teste</span>}
                {canFavorite && <button className={`fav-toggle${favorite ? ' is-favorite' : ''}`} type="button" aria-pressed={favorite} aria-label={`${favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}: ${exercise.name}`} onClick={() => toggleFavorite(exercise)}>
                  <SwapIcon active={favorite ? 'on' : 'off'} icons={{ on: <Star size={18} weight="fill" />, off: <Star size={18} weight="bold" /> }} />
                </button>}
                <details className="student-menu">
                  <summary aria-label={`Ações para ${exercise.name}`}><DotsThree size={22} weight="bold" /></summary>
                  <div className="student-menu-popover">
                    <button type="button" className="menu-neutral" onClick={event => { const tile = event.currentTarget.closest('article'); closeMenuOf(event.currentTarget); openDetail(exercise, tile?.querySelector<HTMLElement>('.exercise-tile-open')) }}><Info size={17} />Detalhes</button>
                    <Link to={`/exercises/${exercise.id}/edit`}><PencilSimple size={17} />Editar</Link>
                    <button type="button" onClick={event => { closeMenuOf(event.currentTarget); handleDelete(exercise) }} disabled={deletingId !== null}><Trash size={17} />{deletingId === exercise.id ? 'Excluindo...' : 'Excluir'}</button>
                  </div>
                </details>
              </article>
            })}
          </div>
        </section>
      })}
    </>}

    {selected && <ExerciseDrawer
      exercise={selected}
      meta={catalogFor(selected)}
      favorite={favorites.has(selected.id)}
      onToggleFavorite={() => toggleFavorite(selected)}
      onDelete={() => handleDelete(selected)}
      onClose={() => setSelected(null)}
    />}
    {confirmDialog}
  </section>
}
