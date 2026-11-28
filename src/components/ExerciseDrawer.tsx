import { PencilSimple, Star, Trash, X } from '@phosphor-icons/react'
import { useId, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { CatalogEntry } from '../services/exerciseCatalog'
import { Exercise } from '../services/exercises'
import { categoryOf, equipmentIcon } from '../utils/visual'
import ExerciseArt from './ExerciseArt'
import SwapIcon from './SwapIcon'

type Props = {
  exercise: Exercise
  meta?: CatalogEntry
  favorite: boolean
  onToggleFavorite: () => void
  onDelete: () => void
  onClose: () => void
}

/**
 * Detalhe do exercício em <dialog>: folha inferior no celular, painel lateral no desktop.
 * Foco preso no painel, Esc/toque fora fecham. Orientações são gerais (sem carga ou prescrição).
 */
export default function ExerciseDrawer({ exercise, meta, favorite, onToggleFavorite, onDelete, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const opener = useRef(document.activeElement as HTMLElement | null)
  const category = categoryOf(exercise.muscleGroup)
  const description = exercise.description || meta?.description

  // useLayoutEffect: abre o modal no mesmo commit do render (necessário para a transição de vista).
  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    const origin = opener.current
    return () => { if (origin?.isConnected) origin.focus() }
  }, [])

  function close() {
    ref.current?.close()
    onClose()
  }

  return <dialog
    ref={ref}
    className="exercise-drawer"
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === ref.current) close() }}
  >
    <div className="exercise-drawer-body">
      <span className="drawer-grip" aria-hidden="true" />
      <ExerciseArt muscleGroup={exercise.muscleGroup} equipment={meta?.equipment} seed={exercise.name} size="lg" className="drawer-art" />
      <button className="icon-button drawer-close" type="button" onClick={close} aria-label="Fechar detalhes"><X size={20} weight="bold" /></button>

      <h2 id={titleId}>{exercise.name}</h2>
      <div className="drawer-tags">
        <span className={`group-label tone-${category.tone}`}>{category.icon(14)}{exercise.muscleGroup ?? 'Sem grupo muscular'}</span>
        {meta && <span className="equipment-label">{equipmentIcon(meta.equipment)}{meta.equipment}</span>}
      </div>

      {description && <p className="drawer-description">{description}</p>}

      {meta && meta.steps.length > 0 && <section className="drawer-steps">
        <h3>Como executar</h3>
        <ol>{meta.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <small>Orientação geral. Carga, séries e ajustes ficam a critério do personal.</small>
      </section>}

      <div className="drawer-actions">
        <button className={`button secondary fav-action${favorite ? ' is-favorite' : ''}`} type="button" aria-pressed={favorite} onClick={onToggleFavorite}>
          <SwapIcon active={favorite ? 'on' : 'off'} icons={{ on: <Star size={18} weight="fill" />, off: <Star size={18} weight="bold" /> }} />
          {favorite ? 'Favorito' : 'Favoritar'}
        </button>
        <Link className="button secondary" to={`/exercises/${exercise.id}/edit`}><PencilSimple size={18} />Editar</Link>
        <button className="button secondary danger-text" type="button" onClick={() => { close(); onDelete() }}><Trash size={18} />Excluir</button>
      </div>
    </div>
  </dialog>
}
