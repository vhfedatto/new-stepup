import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { finishInPlayer, logExercise, playerTitle, startFromDetail } from './support/player'
import { API_URL } from './support/env'

/**
 * v0.1.8 — vínculo por @username, permissões da ficha, registro por exercício e dashboards.
 * Preparação (alunos, exercícios, treinos) pela API, para que cada teste exercite pela interface só o que valida.
 * Roda sempre no banco E2E isolado (API 8081; v1.1.1: também no alvo dev); dados com sufixo único.
 */
const PASSWORD = 'stepup123'
const PERSONAL = 'personal@stepup.dev'
const OTHER_PERSONAL = 'outro@stepup.dev'

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`

async function apiLogin(email: string) {
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/login', { data: { email, password: PASSWORD } })
  expect(response.ok()).toBeTruthy()
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

async function post(ctx: { api: APIRequestContext; headers: Record<string, string> }, path: string, data: unknown) {
  const response = await ctx.api.post(path, { data, headers: ctx.headers })
  expect(response.status(), `${path}: ${await response.text()}`).toBe(201)
  return response.json()
}

/** Valor de um cartão de resumo da Evolução (ex.: "Treinos concluídos"). */
const stat = (page: Page, label: string) => page.locator('.evo-stats > div').filter({ hasText: label }).locator('dd')

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/(dashboard|my-workouts)$/)
}

test.describe('v0.1.8 — ficha, vínculo e evolução', () => {
  test('personal vincula aluno existente por @username; o aluno aceita e controla o acesso às medidas', async ({ browser }) => {
    const suffix = unique()
    const username = `e2e.${suffix}`
    const email = `aluno-vinculo-${suffix}@test.dev`
    const studentName = `Aluno Vinculo ${suffix}`

    // O Personal Demo cria o aluno com @username e a ficha inicial (peso 70 kg) pela interface.
    const personal = await (await browser.newContext()).newPage()
    await login(personal, PERSONAL)
    await personal.goto('/students/new')
    await personal.getByLabel('Nome').fill(studentName)
    await personal.getByLabel('Email').fill(email)
    await personal.getByLabel('Senha inicial do aluno').fill(PASSWORD)
    await personal.getByLabel('@username (opcional)').fill(`@${username}`)
    await personal.getByText('Ficha inicial (opcional)').click()
    await personal.getByLabel('Objetivo').selectOption({ label: 'Hipertrofia' })
    await personal.getByLabel('Peso (kg)').fill('70')
    await personal.getByRole('button', { name: 'Salvar' }).click()
    await expect(personal).toHaveURL(/\/students$/)
    await expect(personal.locator('article.student-row').filter({ hasText: studentName })).toContainText(`@${username}`)

    // Outro personal envia o convite pelo @ (sem e-mail).
    const other = await (await browser.newContext()).newPage()
    await login(other, OTHER_PERSONAL)
    await other.goto('/students/link')
    await other.getByLabel('@username do aluno').fill(`@${username.toUpperCase()}`)
    await other.getByRole('button', { name: 'Enviar convite' }).click()
    await expect(other.getByRole('status')).toContainText(`Convite enviado para @${username}`)
    await expect(other.locator('.request-card').filter({ hasText: `@${username}` })).toContainText('Aguardando')
    // Convite duplicado é recusado.
    await other.getByLabel('@username do aluno').fill(username)
    await other.getByRole('button', { name: 'Enviar convite' }).click()
    await expect(other.getByRole('alert')).toBeVisible()

    // O aluno vê o aviso, aceita no Perfil; o novo vínculo começa sem acesso às medidas.
    const student = await (await browser.newContext()).newPage()
    await login(student, email)
    await expect(student.getByRole('link', { name: /personal quer acompanhar você/ })).toBeVisible()
    await student.getByRole('link', { name: /personal quer acompanhar você/ }).click()
    await expect(student).toHaveURL(/\/my-profile$/)
    const invite = student.locator('.request-card').filter({ hasText: 'Outro Personal' })
    await invite.getByRole('button', { name: 'Aceitar' }).click()
    await expect(invite).toHaveCount(0)
    const otherLink = student.locator('.link-card').filter({ hasText: 'Outro Personal' })
    await expect(otherLink.getByRole('switch', { name: /Ver minhas medidas/ })).not.toBeChecked()
    await expect(otherLink.getByRole('switch', { name: /Registrar e corrigir medidas/ })).toBeDisabled()
    // O vínculo do personal que criou a conta mantém ver/editar.
    const creatorLink = student.locator('.link-card').filter({ hasText: 'Personal Demo' })
    await expect(creatorLink.getByRole('switch', { name: /Ver minhas medidas/ })).toBeChecked()

    // Sem permissão: o outro personal vê o aluno, mas não a ficha.
    await other.goto('/students')
    await other.locator('article.student-row').filter({ hasText: studentName }).getByRole('link', { name: new RegExp(studentName) }).click()
    await other.getByRole('button', { name: 'Ficha' }).click()
    await expect(other.getByText('não liberou a visualização da ficha')).toBeVisible()

    // O aluno libera só a visualização (a API grava; a tela reflete o estado salvo).
    await otherLink.getByText('Ver minhas medidas').click()
    await expect(otherLink.getByRole('switch', { name: /Ver minhas medidas/ })).toBeChecked()
    await expect(otherLink).toContainText('Permissões alteradas em')

    await other.reload()
    await expect(other.getByText('Somente leitura')).toBeVisible()
    await expect(other.locator('.ficha-summary')).toContainText('70 kg')
    await expect(other.locator('.ficha-summary')).toContainText('Hipertrofia')
    await expect(other.getByRole('button', { name: 'Registrar medida' })).toHaveCount(0)

    // O aluno registra uma medida; o histórico mostra a autoria (personal no registro inicial, "por você" no novo).
    // v1.1.1: já existe peso de hoje (registrado pelo personal no cadastro) → o app pergunta se é correção ou
    // outra medição; aqui é uma segunda pesagem legítima.
    await student.getByRole('button', { name: 'Registrar medida' }).click()
    const dialog = student.getByRole('dialog', { name: 'Registrar medida' })
    await dialog.getByLabel('Peso (kg)').fill('71,5')
    await dialog.getByRole('button', { name: 'Registrar medida' }).click()
    const sameDay = student.getByRole('dialog', { name: 'Já existe medida neste dia' })
    await expect(sameDay).toContainText('70 kg')
    await sameDay.getByRole('button', { name: 'É outra medição, registrar' }).click()
    await expect(student.getByText('Nova medição registrada no mesmo dia.')).toBeVisible()
    await student.getByRole('button', { name: 'Medidas' }).click()
    await expect(student.locator('.measure-list li').first()).toContainText('71,5 kg')
    await expect(student.locator('.measure-list li').first()).toContainText('por você')
    await expect(student.locator('.measure-list')).toContainText('por Personal Demo')

    for (const page of [personal, other, student]) await page.context().close()
  })

  test('aluno registra exercício a exercício, retoma após recarregar e vê a evolução; personal acompanha', async ({ browser }) => {
    const suffix = unique()
    const email = `aluno-exec-${suffix}@test.dev`
    const studentName = `Aluno Execucao ${suffix}`
    const workoutName = `Treino Execucao ${suffix}`

    const setup = await apiLogin(PERSONAL)
    const created = await post(setup, '/students', { name: studentName, email, password: PASSWORD, weightKg: 80 })
    const squat = await post(setup, '/exercises', { name: `Agachamento E2E ${suffix}`, muscleGroup: 'Pernas' })
    const row = await post(setup, '/exercises', { name: `Remada E2E ${suffix}`, muscleGroup: 'Costas' })
    await post(setup, '/workouts', {
      studentId: created.id, name: workoutName,
      exercises: [{ exerciseId: squat.id, sets: 3, repetitions: 10, restSeconds: 60 }, { exerciseId: row.id, sets: 2, repetitions: 12 }],
    })
    await setup.api.dispose()

    const student = await (await browser.newContext()).newPage()
    await login(student, email)
    await student.locator('a.workout-card').filter({ hasText: workoutName }).click()
    await expect(student.getByRole('heading', { name: workoutName })).toBeVisible()
    await startFromDetail(student)

    // Player: a série vem preenchida com o prescrito; a série 2 rendeu 8 reps.
    await student.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await expect(student.getByLabel('Repetições')).toHaveValue('10')
    await student.getByRole('button', { name: 'Voltar' }).click()
    await logExercise(student, 3, [undefined, 8])
    await expect(playerTitle(student)).toHaveText(`Remada E2E ${suffix}`)
    // Finalizar só aparece quando não houver pendência.
    await expect(student.getByRole('button', { name: 'Finalizar treino' })).toHaveCount(0)
    await expect(student.locator('.player-finish-hint').first()).toContainText('Falta 1 exercício para finalizar')

    // O progresso está no servidor: recarregar retoma do mesmo ponto.
    await student.reload()
    await expect(playerTitle(student)).toHaveText(`Remada E2E ${suffix}`)
    await student.getByRole('button', { name: 'Anterior' }).click()
    await expect(student.locator('.player-sets li').nth(0)).toContainText('10 reps')
    await expect(student.locator('.player-sets li').nth(1)).toContainText('8 reps')
    await student.getByRole('button', { name: 'Próximo exercício' }).click()
    await logExercise(student, 2)
    await finishInPlayer(student)

    // Dashboard do aluno: dados reais do treino recém-registrado.
    await student.getByRole('link', { name: 'Evolução' }).first().click()
    await expect(student).toHaveURL(/\/my-evolution$/)
    await expect(stat(student, 'Treinos concluídos')).toHaveText('1')
    await expect(student.getByRole('img', { name: /Treinos concluídos por semana/ })).toBeVisible()
    await expect(student.getByLabel('Exercício')).toBeVisible()
    // Um registro só: mostra o registro (sem gráfico nem comparação inventada; v0.1.9).
    await expect(student.locator('.evo-compare')).toContainText('Único registro')
    await expect(student.locator('.evo-compare')).toContainText('10 · 8 · 10')
    await expect(student.getByRole('img', { name: /Total de repetições de Agachamento E2E/ })).toHaveCount(0)
    await expect(stat(student, 'Peso atual')).toHaveText('80 kg')
    await student.getByRole('button', { name: '30 dias' }).click()
    await expect(student.getByRole('button', { name: '30 dias' })).toHaveAttribute('aria-pressed', 'true')
    await expect(stat(student, 'Treinos concluídos')).toHaveText('1')

    // Personal: detalhe por exercício na conclusão e a seção Evolução do aluno.
    const personal = await (await browser.newContext()).newPage()
    await login(personal, PERSONAL)
    await personal.goto(`/students/${created.id}?tab=evolution`)
    await expect(stat(personal, 'Treinos concluídos')).toHaveText('1')
    await expect(personal.locator('.evolution').getByText(workoutName)).toBeVisible()
    await expect(personal.locator('.evolution')).toContainText('2 de 2 exercícios registrados')

    for (const page of [personal, student]) await page.context().close()
  })
})
