import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { API_URL } from './support/env'
import { startFromDetail } from './support/player'

/**
 * v0.1.10 — regressões dos defeitos corrigidos na auditoria de estabilidade. Cada teste reproduz o cenário
 * do defeito pela interface, com dados reais persistidos (preparação pela API, sufixo único).
 */
const PASSWORD = 'stepup123'
const PERSONAL = 'personal@stepup.dev'
const OTHER_PERSONAL = 'outro@stepup.dev'

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`
type Ctx = { api: APIRequestContext; headers: Record<string, string> }

async function apiLogin(email: string): Promise<Ctx> {
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/login', { data: { email, password: PASSWORD } })
  expect(response.ok()).toBeTruthy()
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

async function send(ctx: Ctx, method: 'post' | 'put' | 'delete', path: string, data?: unknown, extra: Record<string, string> = {}) {
  const response = await ctx.api[method](path, { data, headers: { ...ctx.headers, ...extra } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy()
  return response.status() === 204 ? null : response.json()
}

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/(dashboard|my-workouts)$/)
}

/** Personal solicita o vínculo por @username e o aluno aceita (pela API). */
async function linkByRequest(personal: Ctx, student: Ctx, username: string) {
  const sent = await send(personal, 'post', '/link-requests', { username })
  return send(student, 'post', `/me/link-requests/${sent.id}/accept`)
}

test.describe('v0.1.10 — regressões de estabilidade', () => {
  test('aluno removido: os treinos dele saem do painel e da lista de treinos do personal', async ({ page }) => {
    const suffix = unique()
    const personal = await apiLogin(PERSONAL)
    const student = await send(personal, 'post', '/students', { name: `Aluno Removido ${suffix}`, email: `removido-${suffix}@test.dev`, password: PASSWORD })
    const exercise = await send(personal, 'post', '/exercises', { name: `Supino E ${suffix}`, muscleGroup: 'Peito' })
    const workoutName = `Treino Removido ${suffix}`
    await send(personal, 'post', '/workouts', { studentId: student.id, name: workoutName, exercises: [{ exerciseId: exercise.id, sets: 3, repetitions: 10 }] })

    await login(page, PERSONAL)
    const activeCount = page.locator('.dash-stats a').filter({ hasText: 'treinos ativos' }).locator('strong')
    await expect(activeCount).not.toHaveText('–')
    const before = Number(await activeCount.textContent())
    await page.goto('/workouts')
    await expect(page.getByText(workoutName)).toBeVisible()

    // Remoção do aluno (exclusão lógica já existente).
    await send(personal, 'delete', `/students/${student.id}`)
    await personal.api.dispose()

    await page.goto('/dashboard')
    await expect(activeCount).toHaveText(String(before - 1))
    await page.goto('/workouts')
    await expect(page.getByRole('heading', { name: 'Treinos' })).toBeVisible()
    await expect(page.locator('main')).not.toContainText(workoutName)
  })

  test('revínculo por convite: conta criada pelo personal volta como conta própria do aluno, sem edição de conta', async ({ page }) => {
    const suffix = unique()
    const personal = await apiLogin(PERSONAL)
    const other = await apiLogin(OTHER_PERSONAL)
    const email = `revinculo-${suffix}@test.dev`
    const name = `Aluna Revínculo ${suffix}`
    const created = await send(personal, 'post', '/students', { name, email, password: PASSWORD })
    const studentApi = await apiLogin(email)
    // Conta continua ativa depois que o personal remove o vínculo: ela treina também com outro personal.
    await linkByRequest(other, studentApi, created.username)
    await send(personal, 'delete', `/students/${created.id}`)
    const relinked = await linkByRequest(personal, studentApi, created.username)
    expect(relinked.id).toBe(created.id)
    expect(relinked.origin).toBe('LINKED')
    await Promise.all([personal.api.dispose(), other.api.dispose(), studentApi.api.dispose()])

    await login(page, PERSONAL)
    await page.goto('/students')
    await page.getByLabel('Buscar aluno').fill(suffix)
    await page.getByLabel(`Ações para ${name}`).click()
    const menu = page.locator('.student-menu[open]')
    await expect(menu.getByRole('button', { name: 'Desvincular' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Editar' })).toHaveCount(0)

    // Acesso direto pela URL: explica em vez de oferecer um formulário que a API recusaria.
    await page.goto(`/students/${created.id}/edit`)
    await expect(page.getByText('Este aluno tem conta própria: só ele altera nome, e-mail e senha.')).toBeVisible()
    await expect(page.getByLabel('E-mail')).toHaveCount(0)
  })

  test('execução finalizada em outro aparelho: registrar mostra o estado real, sem execução fantasma', async ({ page }) => {
    const suffix = unique()
    const personal = await apiLogin(PERSONAL)
    const email = `dois-aparelhos-${suffix}@test.dev`
    const student = await send(personal, 'post', '/students', { name: `Aluno Dois Aparelhos ${suffix}`, email, password: PASSWORD })
    const squat = await send(personal, 'post', '/exercises', { name: `Agachamento D ${suffix}`, muscleGroup: 'Pernas' })
    const row = await send(personal, 'post', '/exercises', { name: `Remada D ${suffix}`, muscleGroup: 'Costas' })
    const workout = await send(personal, 'post', '/workouts', {
      studentId: student.id, name: `Treino Dois Aparelhos ${suffix}`,
      exercises: [{ exerciseId: squat.id, sets: 2, repetitions: 10 }, { exerciseId: row.id, sets: 2, repetitions: 12 }],
    })
    await personal.api.dispose()

    await login(page, email)
    await page.goto(`/my-workouts/${workout.id}`)
    await startFromDetail(page)
    await expect(page.locator('.player-heading strong')).toHaveText('Exercício 1 de 2')

    // "Outro aparelho": registra tudo e finaliza pela API.
    const otherDevice = await apiLogin(email)
    const base = `/me/workouts/${workout.id}/execution`
    await send(otherDevice, 'put', `${base}/exercises/1`, { reps: [10, 10] })
    await send(otherDevice, 'put', `${base}/exercises/2`, { reps: [12, 12] })
    await send(otherDevice, 'post', `${base}/finish`, undefined, { 'Idempotency-Key': randomUUID() })
    await otherDevice.api.dispose()

    // O player ainda mostra a execução antiga; salvar a série é recusado (409) e a tela volta ao estado real,
    // sem criar sessão fantasma nem gravar a série.
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Salvar série 1' }).click()
    await expect(page.getByText('Este treino não está mais em andamento (foi finalizado ou descartado em outro aparelho).')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Nenhum treino em andamento' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
    const check = await apiLogin(email)
    // Nenhuma sessão em andamento foi recriada (204 = sem execução aberta).
    expect((await check.api.get(`/me/workouts/${workout.id}/execution`, { headers: check.headers })).status()).toBe(204)
    await check.api.dispose()
  })
})
