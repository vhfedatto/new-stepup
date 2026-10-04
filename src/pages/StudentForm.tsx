import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import StudentForm from '../components/students/StudentForm'
import { errorMessage } from '../services/api'
import { createStudent, getStudentById, Student, StudentInput, updateStudent } from '../services/students'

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
    getStudentById(id)
      .then((item) => { if (active) setStudent(item) })
      .catch((error) => { if (active) setLoadError(errorMessage(error, 'Não foi possível encontrar esse aluno.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  const initialValues = useMemo(() => student ? { name: student.name, email: student.email } : undefined, [student])

  async function handleSubmit(values: StudentInput) {
    if (id) await updateStudent(id, values)
    else await createStudent(values)
    navigate('/students', { state: { feedback: id ? 'Aluno atualizado com sucesso.' : 'Aluno cadastrado com sucesso.' } })
  }

  return <StudentForm mode={editing ? 'edit' : 'create'} initialValues={initialValues} loading={loading} loadError={loadError} onSubmit={handleSubmit} onCancel={() => navigate('/students')} />
}
