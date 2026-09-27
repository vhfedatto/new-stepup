import { PencilSimple, Trash } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { Student } from '../services/students'

type StudentListProps = { students: Student[]; onDelete: (student: Student) => void; deletingId: string | null }
function initials(name: string) { return name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase() }
export default function StudentList({ students, onDelete, deletingId }: StudentListProps) { return <div className="student-list" role="list">{students.map(student => <article className="student-row" key={student.id} role="listitem"><div className="student-summary"><div className="student-avatar" aria-hidden="true">{initials(student.name)}</div><div><h2>{student.name}</h2><p>{student.email}</p></div></div><div className="student-actions"><Link className="text-button" to={`/students/${student.id}/edit`}><PencilSimple size={17} />Editar</Link><button className="text-button danger" onClick={() => onDelete(student)} disabled={deletingId === student.id}><Trash size={17} />{deletingId === student.id ? 'Excluindo...' : 'Excluir'}</button></div></article>)}</div> }
