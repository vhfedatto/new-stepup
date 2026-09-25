import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import StudentForm from '../components/students/StudentForm'
import { createStudent, getStudentById, Student, updateStudent } from '../services/students'

export default function StudentFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const [student, setStudent] = useState<Student | undefined>()
  const [loading, setLoading] = useState(editing)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (!id) return
    let active = true
    getStudentById(id).then((item) => { if (active) setStudent(item) }).catch(() => { if (active) setLoadError('Não foi possível encontrar esse aluno.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function handleSubmit(values: Omit<Student, 'id'>) {
    if (id) await updateStudent(id, values)
    else await createStudent(values)
    navigate('/students', { state: { feedback: id ? 'Aluno atualizado com sucesso.' : 'Aluno cadastrado com sucesso.' } })
  }

  return <StudentForm mode={editing ? 'edit' : 'create'} initialValues={student ? { name: student.name, email: student.email } : undefined} loading={loading} loadError={loadError} onSubmit={handleSubmit} onCancel={() => navigate('/students')} />
}
