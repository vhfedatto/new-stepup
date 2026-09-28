import { DotsThree, PencilSimple, Trash } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { Student } from '../services/students'
import StudentAvatar from './StudentAvatar'

type StudentListProps = {
  students: Student[]
  onDelete: (student: Student) => void
  deletingId: number | null
}

export default function StudentList({ students, onDelete, deletingId }: StudentListProps) {
  return <div className="student-list" role="list">
    {students.map(student => <article className="student-row" key={student.id} role="listitem">
      <Link className="student-summary" to={`/students/${student.id}`}>
        <StudentAvatar name={student.name} />
        <div className="student-copy"><h2>{student.name}</h2><p>{student.email}</p></div>
      </Link>
      <details className="student-menu">
        <summary aria-label={`Ações para ${student.name}`}><DotsThree size={24} weight="bold" /></summary>
        <div className="student-menu-popover">
          <Link to={`/students/${student.id}/edit`}><PencilSimple size={17} />Editar</Link>
          <button type="button" onClick={() => onDelete(student)} disabled={deletingId === student.id}><Trash size={17} />{deletingId === student.id ? 'Excluindo...' : 'Excluir'}</button>
        </div>
      </details>
    </article>)}
  </div>
}
