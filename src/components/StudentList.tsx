import { Student } from '../services/students'

type StudentListProps = { students: Student[]; onDelete: (student: Student) => void; deletingId: string | null }

export default function StudentList({ students, onDelete, deletingId }: StudentListProps) {
  return <div className="student-list" role="list">{students.map((student) => <article className="student-row" key={student.id} role="listitem"><div><h2>{student.name}</h2><p>{student.email}</p></div><div className="student-actions"><a className="text-button" href={`/students/${student.id}/edit`}>Editar</a><button className="text-button danger" onClick={() => onDelete(student)} disabled={deletingId === student.id}>{deletingId === student.id ? 'Excluindo...' : 'Excluir'}</button></div></article>)}</div>
}
