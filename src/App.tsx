import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import ProtectedRoute from './components/ProtectedRoute'
import Students from './pages/Students'
import StudentForm from './pages/StudentForm'

export default function App() {
  return <Routes><Route element={<AppLayout />}><Route path="/login" element={<Login />} /><Route element={<ProtectedRoute />}><Route path="/dashboard" element={<Dashboard />} /><Route path="/students" element={<Students />} /><Route path="/students/new" element={<StudentForm />} /><Route path="/students/:id/edit" element={<StudentForm />} /></Route><Route path="*" element={<Navigate to="/login" replace />} /></Route></Routes>
}
