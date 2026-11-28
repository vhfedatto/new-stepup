import { ClipboardText, DotsThree, PencilSimple, Trash } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { Student } from '../services/students'
import { RECENT_DAYS, StudentWorkoutStats, withoutRecentCompletion } from '../services/workouts'
import { plural } from '../utils/format'
import { timeAgo } from '../utils/visual'
import { closeMenuOf } from './menu'
import StudentAvatar from './StudentAvatar'

type StudentListProps = {
  students: Student[]
  onDelete: (student: Student) => void
  deletingId: number | null
  /** Treinos ativos por aluno; ausente quando a lista de treinos não pôde ser carregada. */
  stats?: Map<number, StudentWorkoutStats>
}

const fromList = { from: '/students', fromLabel: 'Alunos' }

export default function StudentList({ students, onDelete, deletingId, stats }: StudentListProps) {
  return <div className="student-list" role="list">
    {students.map(student => {
      const info = stats?.get(student.id)
      return <article className={`student-row${deletingId === student.id ? ' is-busy' : ''}`} key={student.id} role="listitem" aria-busy={deletingId === student.id}>
        <Link className="student-summary" to={`/students/${student.id}`}>
          <StudentAvatar name={student.name} />
          <div className="student-copy">
            <h2>{student.name}</h2>
            <p>{student.username ? `@${student.username} · ` : ''}{student.email}</p>
            {/* Indicadores informativos (v0.1.9), só de dados reais dos treinos deste personal. */}
            {info && <p className="student-activity">
              {info.inProgress > 0
                ? <span className="activity-tag running">Treino em andamento</span>
                : withoutRecentCompletion(info.lastCompletedAt)
                  ? <span className="activity-tag">{info.lastCompletedAt ? `Sem conclusão há ${RECENT_DAYS}+ dias` : 'Nenhuma conclusão ainda'}</span>
                  : null}
              {info.lastCompletedAt && <span>Último treino {timeAgo(info.lastCompletedAt)}</span>}
            </p>}
          </div>
        </Link>
        {stats && <span className={`chip${info ? '' : ' chip-warning'}`}>{info ? plural(info.count, 'treino') : 'Sem treino'}</span>}
        <details className="student-menu">
          <summary aria-label={`Ações para ${student.name}`}><DotsThree size={24} weight="bold" /></summary>
          <div className="student-menu-popover">
            <Link to={`/workouts/new?studentId=${student.id}`} state={fromList}><ClipboardText size={17} />Criar treino</Link>
            {/* Conta vinculada por convite é do aluno: só ele altera nome, e-mail e senha. */}
            {student.origin !== 'LINKED' && <Link to={`/students/${student.id}/edit`} state={fromList}><PencilSimple size={17} />Editar</Link>}
            <button type="button" onClick={event => { closeMenuOf(event.currentTarget); onDelete(student) }} disabled={deletingId !== null}><Trash size={17} />{deletingId === student.id ? (student.origin === 'LINKED' ? 'Desvinculando...' : 'Excluindo...') : (student.origin === 'LINKED' ? 'Desvincular' : 'Excluir')}</button>
          </div>
        </details>
      </article>
    })}
  </div>
}
