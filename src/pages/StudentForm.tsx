import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import StudentForm from '../components/students/StudentForm'
import { errorMessage } from '../services/api'
import { createStudent, getStudentById, Student, StudentInput, updateStudent } from '../services/students'

export default function StudentFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const back = useBackTarget({ to: '/students', label: 'Alunos' })
  const [student, setStudent] = useState<Student | undefined>()
  const [loading, setLoading] = useState(editing)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (!id) return
    let active = true
    getStudentById(id)
      .then((item) => {
        if (!active) return
        // Conta própria (vínculo por convite): a API recusa a edição; a tela explica em vez de oferecer o formulário.
        if (item.origin === 'LINKED') setLoadError('Este aluno tem conta própria: só ele altera nome, e-mail e senha.')
        else setStudent(item)
      })
      .catch((error) => { if (active) setLoadError(errorMessage(error, 'Não foi possível encontrar esse aluno.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  const initialValues = useMemo(() => student ? { name: student.name, email: student.email } : undefined, [student])

  async function handleSubmit(values: StudentInput) {
    if (id) {
      await updateStudent(id, values)
      navigate(back.to, { state: { feedback: 'Aluno atualizado.' } })
      return
    }
    const created = await createStudent(values)
    // Próximo passo do fluxo: atribuir um treino ao aluno recém-cadastrado.
    navigate('/students', { state: { feedback: {
      text: 'Aluno cadastrado. Que tal criar o primeiro treino?',
      action: { to: `/workouts/new?studentId=${created.id}`, label: 'Criar treino', state: { from: '/students', fromLabel: 'Alunos' } },
    } } })
  }

  return <div className="form-page">
    <BackLink {...back} />
    <StudentForm mode={editing ? 'edit' : 'create'} initialValues={initialValues} loading={loading} loadError={loadError} onSubmit={handleSubmit} onCancel={() => navigate(back.to)} />
  </div>
}
