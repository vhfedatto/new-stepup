import { expect, Page, test } from '@playwright/test'
import { finishInPlayer, logExercise, startFromDetail } from './support/player'

const PERSONAL_EMAIL = 'personal@stepup.dev'
const STUDENT_PASSWORD = 'stepup123'

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  if (email !== PERSONAL_EMAIL || password !== 'senha-incorreta') {
    await expect(page).toHaveURL(/\/(dashboard|my-workouts)$/)
  }
}

/** v1.1.1: "Sair" fica no menu da conta (avatar/nome), na barra lateral (desktop) ou no cabeçalho (celular). */
async function logout(page: Page) {
  const menu = page.locator('details.user-menu').filter({ visible: true }).first()
  await menu.locator('summary').click()
  await menu.getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login$/)
}

test.describe('STEP-18 — fluxo principal Front → API → Banco', () => {
  test('personal cria e atribui treino, student conclui, personal consulta a conclusão', async ({ page }) => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
    const studentName = `Aluno E2E ${suffix}`
    const studentEmail = `aluno-e2e-${suffix}@test.dev`
    const exerciseName = `Exercício E2E ${suffix}`
    const workoutName = `Treino E2E ${suffix}`

    await login(page, PERSONAL_EMAIL, STUDENT_PASSWORD)
    await expect(page).toHaveURL(/\/dashboard$/)

    await page.goto('/students/new')
    await page.getByLabel('Nome').fill(studentName)
    await page.getByLabel('Email').fill(studentEmail)
    await page.getByLabel('Senha inicial do aluno').fill(STUDENT_PASSWORD)
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/students$/)
    await expect(page.getByText(studentName)).toBeVisible()

    await page.goto('/exercises/new')
    await page.getByLabel('Nome').fill(exerciseName)
    await page.getByLabel('Grupo muscular (opcional)').fill('Integração')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/exercises$/)
    await expect(page.getByText(exerciseName, { exact: true })).toBeVisible()

    await page.goto('/workouts/new')
    await page.getByLabel('Aluno').selectOption({ label: `${studentName} (${studentEmail})` })
    await page.getByLabel('Nome do treino').fill(workoutName)
    // Seleção visual (v0.1.7): busca na biblioteca, marca o exercício e confirma.
    await page.getByRole('button', { name: 'Escolher exercícios' }).click()
    const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
    await picker.getByLabel('Buscar exercício').fill(exerciseName)
    await picker.getByRole('button', { name: exerciseName }).click()
    await picker.getByRole('button', { name: 'Adicionar 1 exercício' }).click()
    await expect(picker).toHaveCount(0)
    await expect(page.getByText(exerciseName, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Salvar e atribuir' }).click()
    await expect(page).toHaveURL(/\/workouts\/\d+$/)
    const workoutUrl = page.url()
    await expect(page.getByRole('heading', { name: workoutName })).toBeVisible()
    await expect(page.getByRole('link', { name: studentName, exact: true })).toBeVisible()

    await logout(page)
    await login(page, studentEmail, STUDENT_PASSWORD)
    await expect(page).toHaveURL(/\/my-workouts$/)
    await page.locator('a.workout-card').filter({ hasText: workoutName }).click()
    await expect(page).toHaveURL(/\/my-workouts\/\d+$/)
    await expect(page.getByRole('heading', { name: workoutName })).toBeVisible()
    // v1.2.x: execução no Workout Player (Iniciar → séries → Finalizar); nada é registrado sem ação explícita.
    await startFromDetail(page)
    await expect(page.locator('.player-heading strong')).toHaveText('Exercício 1 de 1')
    // Séries prescritas = padrão do montador; lidas do próprio player.
    const sets = Number(await page.locator('.player-dose div').filter({ hasText: 'Séries' }).locator('dd').textContent())
    expect(sets).toBeGreaterThan(0)
    await logExercise(page, sets)
    await expect(page.locator('.player-setline')).toHaveText(sets === 1 ? 'Concluído · 1 série' : `Concluído · ${sets} séries`)
    await finishInPlayer(page)

    // O aluno seed não deve enxergar o treino recém-atribuído a outro aluno.
    // Mantém a sessão do fluxo principal intacta para a consulta final do Personal.
    const isolationContext = await page.context().browser()!.newContext()
    const isolationPage = await isolationContext.newPage()
    await login(isolationPage, 'aluno@stepup.dev', STUDENT_PASSWORD)
    await expect(isolationPage).toHaveURL(/\/my-workouts$/)
    await isolationPage.goto(workoutUrl.replace('/workouts/', '/my-workouts/'))
    await expect(isolationPage).toHaveURL(/\/my-workouts\/\d+$/)
    await expect(isolationPage.getByRole('alert')).toContainText(/Registro não encontrado|Treino não encontrado/)
    await isolationContext.close()

    const personalContext = await page.context().browser()!.newContext()
    const personalPage = await personalContext.newPage()
    await login(personalPage, PERSONAL_EMAIL, STUDENT_PASSWORD)
    await expect(personalPage).toHaveURL(/\/dashboard$/)
    await personalPage.goto(workoutUrl)
    await expect(personalPage.getByRole('heading', { name: /Conclusões \(1\)/ })).toBeVisible()
    await expect(personalPage.getByText('Concluído em')).toBeVisible()
    await personalPage.getByText('Ver exercícios registrados').click()
    await expect(personalPage.locator('.session-detail')).toContainText(exerciseName)
    await personalContext.close()
  })

  test('login inválido mantém o usuário na tela com feedback', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('E-mail').fill(PERSONAL_EMAIL)
    await page.getByRole('textbox', { name: 'Senha' }).fill('senha-incorreta')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('alert')).toBeVisible()
  })

  test('rota privada sem sessão redireciona para login', async ({ page }) => {
    await page.goto('/students')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('personal edita e exclui aluno e exercício pela interface', async ({ page }) => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
    const studentName = `Aluno CRUD ${suffix}`
    const editedStudentName = `${studentName} Editado`
    const studentEmail = `aluno-crud-${suffix}@test.dev`
    const exerciseName = `Exercicio CRUD ${suffix}`
    const editedExerciseName = `${exerciseName} Editado`

    await login(page, PERSONAL_EMAIL, STUDENT_PASSWORD)

    await page.goto('/students/new')
    await page.getByLabel('Nome').fill(studentName)
    await page.getByLabel('Email').fill(studentEmail)
    await page.getByLabel('Senha inicial do aluno').fill(STUDENT_PASSWORD)
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/students$/)

    const studentRow = page.locator('article.student-row').filter({ hasText: studentName })
    await studentRow.locator('summary').click()
    await studentRow.getByRole('link', { name: 'Editar' }).click()
    await page.getByLabel('Nome').fill(editedStudentName)
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/students$/)
    await expect(page.getByText(editedStudentName, { exact: true })).toBeVisible()

    const editedStudentRow = page.locator('article.student-row').filter({ hasText: editedStudentName })
    await editedStudentRow.locator('summary').click()
    await editedStudentRow.getByRole('button', { name: 'Excluir' }).click()
    // Confirmação no modal da aplicação (substituiu o window.confirm na v0.1.3).
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir aluno' }).click()
    await expect(editedStudentRow).toHaveCount(0)

    await page.goto('/exercises/new')
    await page.getByLabel('Nome').fill(exerciseName)
    await page.getByLabel('Grupo muscular (opcional)').fill('Core')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/exercises$/)

    const exerciseRow = page.locator('article.student-row').filter({ hasText: exerciseName })
    await exerciseRow.locator('summary').click()
    await exerciseRow.getByRole('link', { name: 'Editar' }).click()
    await page.getByLabel('Nome').fill(editedExerciseName)
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page).toHaveURL(/\/exercises$/)
    await expect(page.getByText(editedExerciseName, { exact: true })).toBeVisible()

    const editedExerciseRow = page.locator('article.student-row').filter({ hasText: editedExerciseName })
    await editedExerciseRow.locator('summary').click()
    await editedExerciseRow.getByRole('button', { name: 'Excluir' }).click()
    // Confirmação no modal da aplicação (substituiu o window.confirm na v0.1.3).
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir exercício' }).click()
    await expect(editedExerciseRow).toHaveCount(0)
  })
})
