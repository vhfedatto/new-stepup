import { expect, Page, test } from '@playwright/test'

const PERSONAL_EMAIL = 'personal@stepup.dev'
const STUDENT_PASSWORD = 'stepup123'

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

async function logout(page: Page) {
  const desktopLogout = page.locator('.sidebar-logout')
  if (await desktopLogout.isVisible()) {
    await desktopLogout.click()
  } else {
    await page.locator('.header-menu summary').click()
    await page.locator('.header-menu-popover button').click()
  }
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
    await page.getByLabel('Exercícios').selectOption({ label: `${exerciseName} — Integração` })
    await page.getByRole('button', { name: 'Adicionar' }).click()
    await expect(page.getByText(exerciseName, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Salvar e atribuir' }).click()
    await expect(page).toHaveURL(/\/workouts\/\d+$/)
    const workoutUrl = page.url()
    await expect(page.getByRole('heading', { name: workoutName })).toBeVisible()
    await expect(page.getByRole('link', { name: studentName, exact: true })).toBeVisible()

    await logout(page)
    await login(page, studentEmail, STUDENT_PASSWORD)
    await expect(page).toHaveURL(/\/my-workouts$/)
    await page.locator('a.home-student-row').filter({ hasText: workoutName }).click()
    await expect(page).toHaveURL(/\/my-workouts\/\d+$/)
    await expect(page.getByRole('heading', { name: workoutName })).toBeVisible()
    await page.getByRole('button', { name: 'Concluir treino' }).click()
    await expect(page.getByRole('status')).toContainText('Treino concluído!')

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
})
