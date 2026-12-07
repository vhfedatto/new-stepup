import { Check, MagnifyingGlass, X } from '@phosphor-icons/react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { catalogFor, getHideTestRecords, GROUP_ORDER, looksLikeTestRecord, recentExerciseIds } from '../services/exerciseCatalog'
import { Exercise } from '../services/exercises'
import { categoryOf } from '../utils/visual'
import ExerciseArt from './ExerciseArt'
import SearchField, { matches } from './SearchField'

type Props = {
  /** Biblioteca já carregada pelo Builder (GET /exercises): o seletor não busca nem guarda dados próprios. */
  exercises: Exercise[]
  /** Quantas vezes cada exercício já está no treino (para sinalizar repetição intencional). */
  inWorkout: Map<number, number>
  onConfirm: (exerciseIds: number[]) => void
  onClose: () => void
}

const groupKey = (exercise: Exercise) => exercise.muscleGroup?.trim().toLowerCase() ?? ''
/** v0.1.2: equipamento vem da API (catálogo global / exercício próprio) ou, nos antigos, do catálogo local. */
const equipmentOf = (exercise: Exercise) => exercise.equipment ?? catalogFor(exercise)?.equipment ?? ''

/**
 * Seleção visual de exercícios para o Workout Builder: busca + grupo muscular combinados, grade com
 * miniaturas e seleção múltipla. A seleção é um conjunto (tocar de novo desmarca, então cliques repetidos
 * não duplicam) e guarda a ordem dos toques, que vira a ordem de entrada no treino. Ela persiste entre
 * buscas e filtros.
 */
export default function ExercisePicker({ exercises: library, inWorkout, onConfirm, onClose }: Props) {
  // Mesma regra da biblioteca (só em desenvolvimento): registros de teste ficam fora, exceto os criados
  // nesta sessão e os que já estão no treino.
  const exercises = useMemo(() => {
    if (!getHideTestRecords()) return library
    const recent = recentExerciseIds()
    return library.filter(exercise => !looksLikeTestRecord(exercise) || recent.has(exercise.id) || inWorkout.has(exercise.id))
  }, [library, inWorkout])
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const opener = useRef(document.activeElement as HTMLElement | null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [equipment, setEquipment] = useState('')
  const [selected, setSelected] = useState<number[]>([])

  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    const origin = opener.current
    return () => { if (origin?.isConnected) origin.focus() }
  }, [])

  const groups = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const exercise of exercises) {
      const key = groupKey(exercise)
      if (!key) continue
      counts.set(key, { label: counts.get(key)?.label ?? exercise.muscleGroup!.trim(), count: (counts.get(key)?.count ?? 0) + 1 })
    }
    const rank = (label: string) => { const i = GROUP_ORDER.indexOf(label); return i === -1 ? GROUP_ORDER.length : i }
    return [...counts.entries()].sort((a, b) => rank(a[1].label) - rank(b[1].label) || a[1].label.localeCompare(b[1].label, 'pt-BR'))
  }, [exercises])

  const equipments = useMemo(() => [...new Set(exercises.map(equipmentOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [exercises])

  const visible = exercises.filter(exercise => matches(query, exercise.name, exercise.muscleGroup, equipmentOf(exercise))
    && (!group || groupKey(exercise) === group) && (!equipment || equipmentOf(exercise) === equipment))

  function toggle(id: number) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }

  function close() {
    ref.current?.close()
    onClose()
  }

  function confirm() {
    if (selected.length === 0) return
    ref.current?.close()
    onConfirm(selected)
  }

  const label = selected.length === 1 ? 'Adicionar 1 exercício' : `Adicionar ${selected.length} exercícios`

  return <dialog
    ref={ref}
    className="picker-dialog"
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === ref.current) close() }}
  >
    <div className="picker-body">
      <header className="picker-head">
        <h2 id={titleId}>Adicionar exercícios</h2>
        <button className="icon-button" type="button" onClick={close} aria-label="Fechar seleção"><X size={20} weight="bold" /></button>
      </header>

      <div className="picker-tools">
        <SearchField value={query} onChange={setQuery} label="Buscar exercício" placeholder="Buscar por nome ou grupo" />
        <div className="filter-chips" role="group" aria-label="Filtrar por grupo muscular">
          <button type="button" className={`filter-chip${group === '' ? ' active' : ''}`} aria-pressed={group === ''} onClick={() => setGroup('')}>Todos<span>{exercises.length}</span></button>
          {groups.map(([key, info]) => {
            const category = categoryOf(info.label)
            return <button key={key} type="button" className={`filter-chip tone-${category.tone}${group === key ? ' active' : ''}`} aria-pressed={group === key} onClick={() => setGroup(current => current === key ? '' : key)}>
              {category.icon(15)}{info.label}<span>{info.count}</span>
            </button>
          })}
        </div>
        {equipments.length > 1 && <div className="filter-chips" role="group" aria-label="Filtrar por equipamento">
          <button type="button" className={`filter-chip${equipment === '' ? ' active' : ''}`} aria-pressed={equipment === ''} onClick={() => setEquipment('')}>Qualquer equipamento</button>
          {equipments.map(item => <button key={item} type="button" className={`filter-chip${equipment === item ? ' active' : ''}`} aria-pressed={equipment === item} onClick={() => setEquipment(current => current === item ? '' : item)}>{item}</button>)}
        </div>}
      </div>

      <div className="picker-scroll">
        {visible.length === 0
          ? <div className="side-empty"><MagnifyingGlass size={22} weight="duotone" aria-hidden="true" /><p>Nenhum exercício encontrado{query ? ` para “${query}”` : ' com estes filtros'}.</p></div>
          : <div className="picker-grid">
              {visible.map(exercise => {
                const order = selected.indexOf(exercise.id)
                const isSelected = order >= 0
                const times = inWorkout.get(exercise.id) ?? 0
                const tone = categoryOf(exercise.muscleGroup).tone
                return <button
                  key={exercise.id}
                  type="button"
                  className={`picker-tile tone-${tone}${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => toggle(exercise.id)}
                >
                  <ExerciseArt muscleGroup={exercise.muscleGroup} equipment={equipmentOf(exercise) || undefined} seed={exercise.name} />
                  <span className="picker-check" aria-hidden="true">{isSelected ? <><Check size={14} weight="bold" /><b>{order + 1}</b></> : null}</span>
                  <span className="picker-tile-copy">
                    <strong>{exercise.name}</strong>
                    <small>{exercise.muscleGroup ?? 'Sem grupo muscular'}{exercise.source === 'CUSTOM' ? ' · meu' : ''}</small>
                  </span>
                  {times > 0 && <span className="picker-in-workout">{isSelected ? 'adicionar de novo' : times === 1 ? 'no treino' : `no treino ${times}x`}</span>}
                </button>
              })}
            </div>}
      </div>

      <footer className="picker-foot">
        <span className="picker-count" aria-live="polite">{selected.length === 0 ? 'Toque para selecionar' : `${selected.length} selecionado${selected.length > 1 ? 's' : ''}`}</span>
        {selected.length > 0 && <button className="clear-filters" type="button" onClick={() => setSelected([])}>Limpar</button>}
        <button className="button" type="button" onClick={confirm} disabled={selected.length === 0}>{selected.length === 0 ? 'Adicionar' : label}</button>
      </footer>
    </div>
  </dialog>
}
