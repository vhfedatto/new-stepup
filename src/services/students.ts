import { apiConfig } from './api'

export interface Student {
  id: string
  name: string
  email: string
}

const MOCK_STORAGE_KEY = 'stepup.students'
const initialMockStudents: Student[] = [
  { id: 'student-1', name: 'Ana Silva', email: 'ana@example.com' },
  { id: 'student-2', name: 'Bruno Costa', email: 'bruno@example.com' },
]

function isApiConfigured() { return Boolean(apiConfig.baseUrl) }

function getMockStudents(): Student[] {
  const stored = localStorage.getItem(MOCK_STORAGE_KEY)
  if (!stored) { localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(initialMockStudents)); return initialMockStudents }
  try { return JSON.parse(stored) as Student[] } catch { localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(initialMockStudents)); return initialMockStudents }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiConfig.baseUrl}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  if (!response.ok) throw new Error('Não foi possível concluir a operação. Tente novamente.')
  return response.json() as Promise<T>
}

export async function listStudents(): Promise<Student[]> {
  if (isApiConfigured()) return request<Student[]>('/students')
  await new Promise((resolve) => setTimeout(resolve, 450))
  return getMockStudents()
}

export async function deleteStudent(id: string): Promise<void> {
  if (isApiConfigured()) { await request(`/students/${id}`, { method: 'DELETE' }); return }
  await new Promise((resolve) => setTimeout(resolve, 350))
  const students = getMockStudents().filter((student) => student.id !== id)
  localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(students))
}
