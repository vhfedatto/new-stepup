import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Dashboard from './pages/Dashboard'
import ProtectedRoute from './components/ProtectedRoute'
import Students from './pages/Students'
import StudentForm from './pages/StudentForm'
import StudentDetail from './pages/StudentDetail'
import StudentExecution from './pages/StudentExecution'
import Exercises from './pages/Exercises'
import ExerciseFormPage from './pages/ExerciseFormPage'
import WorkoutBuilder from './pages/WorkoutBuilder'
import Workouts from './pages/Workouts'
import Settings from './pages/Settings'
import WorkoutDetailPage from './pages/WorkoutDetailPage'
import MyWorkouts from './pages/MyWorkouts'
import MyWorkoutDetail from './pages/MyWorkoutDetail'
import WorkoutPlayer from './pages/WorkoutPlayer'
import MyWorkoutBuilder from './pages/MyWorkoutBuilder'
import MyHistory from './pages/MyHistory'
import MyExecution from './pages/MyExecution'
import MyEvolution from './pages/MyEvolution'
import MyProfile from './pages/MyProfile'
import LinkStudent from './pages/LinkStudent'
import PersonalProfile from './pages/PersonalProfile'
import MyAnamnesis from './pages/MyAnamnesis'
import AnamnesisWizard from './pages/AnamnesisWizard'
import MyNutrition from './pages/MyNutrition'
import NutritionHome from './pages/nutrition/NutritionHome'
import NutritionClients from './pages/nutrition/NutritionClients'
import NutritionClientDetail from './pages/nutrition/NutritionClientDetail'
import NutritionistProfilePage from './pages/nutrition/NutritionistProfilePage'
import { getSession, homePathFor } from './services/session'

function HomeRedirect() {
  const session = getSession()
  return <Navigate to={session ? homePathFor(session.user.role) : '/login'} replace />
}

export default function App() {
  return <Routes>
    <Route element={<AppLayout />}>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route element={<ProtectedRoute role="PERSONAL" />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/students" element={<Students />} />
        <Route path="/students/new" element={<StudentForm />} />
        <Route path="/students/link" element={<LinkStudent />} />
        <Route path="/students/:id" element={<StudentDetail />} />
        <Route path="/students/:id/edit" element={<StudentForm />} />
        <Route path="/students/:id/history/:executionId" element={<StudentExecution />} />
        <Route path="/exercises" element={<Exercises />} />
        <Route path="/exercises/new" element={<ExerciseFormPage />} />
        <Route path="/exercises/:id/edit" element={<ExerciseFormPage />} />
        <Route path="/workouts" element={<Workouts />} />
        <Route path="/workouts/new" element={<WorkoutBuilder />} />
        <Route path="/workouts/:id" element={<WorkoutDetailPage />} />
        <Route path="/workouts/:id/edit" element={<WorkoutBuilder />} />
        {/* v1.1.1: "Meu perfil" do personal. O perfil de um ALUNO para o personal continua em /students/:id. */}
        <Route path="/profile" element={<PersonalProfile />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route element={<ProtectedRoute role="STUDENT" />}>
        <Route path="/my-workouts" element={<MyWorkouts />} />
        <Route path="/my-workouts/new" element={<MyWorkoutBuilder />} />
        <Route path="/my-workouts/:id" element={<MyWorkoutDetail />} />
        <Route path="/my-workouts/:id/edit" element={<MyWorkoutBuilder />} />
        {/* v1.2.x: Workout Player (execução guiada em tela própria, sem a navegação do app). */}
        <Route path="/my-workouts/:id/play" element={<WorkoutPlayer />} />
        <Route path="/my-history" element={<MyHistory />} />
        <Route path="/my-history/:id" element={<MyExecution />} />
        <Route path="/my-evolution" element={<MyEvolution />} />
        <Route path="/my-profile" element={<MyProfile />} />
        {/* v1.2.0 / v0.1.1: anamnese e entrada da Nutrição do aluno. */}
        <Route path="/my-anamnesis" element={<MyAnamnesis />} />
        <Route path="/my-anamnesis/edit" element={<AnamnesisWizard />} />
        <Route path="/my-nutrition" element={<MyNutrition />} />
      </Route>
      {/* v1.2.0 / v0.1.1: área do nutricionista (mesmo login; papel conferido também no backend). */}
      <Route element={<ProtectedRoute role="NUTRITIONIST" />}>
        <Route path="/nutrition" element={<NutritionHome />} />
        <Route path="/nutrition/clients" element={<NutritionClients />} />
        <Route path="/nutrition/clients/link" element={<LinkStudent variant="nutrition" />} />
        <Route path="/nutrition/clients/:id" element={<NutritionClientDetail />} />
        <Route path="/nutrition/anamneses" element={<NutritionClients onlyAnamnesis />} />
        <Route path="/nutrition/profile" element={<NutritionistProfilePage />} />
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Route>
  </Routes>
}
