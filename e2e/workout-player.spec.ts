import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { API_URL } from './support/env'
import { logExercise, playerTitle, startFromDetail } from './support/player'

/**
 * v1.2.x — Student Experience & Workout Player: Início responsivo (banner, atalhos, cards), acordeões estáveis,
 * botão "Iniciar treino" visível acima da navegação inferior e regras do player (navegar não conclui, finalizar é
 * idempotente, personal não executa pelo aluno). Preparação pela API isolada; dados com sufixo único.
 */
const PASSWORD = 'stepup123'
const PERSONAL = 'personal@stepup.dev'
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`
type Ctx = { api: APIRequestContext; headers: Record<string, string> }

async function apiLogin(email: string): Promise<Ctx> {
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/login', { data: { email, password: PASSWORD } })
  expect(response.ok()).toBeTruthy()
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

async function send(ctx: Ctx, method: 'get' | 'post' | 'put', path: string, data?: unknown, extra: Record<string, string> = {}) {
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

/** Aluno com 3 treinos (para a grade de cards) — o 1º com 2 exercícios: supino 2×10 (20 kg, 30s) e prancha 2×12. */
async function setup() {
  const suffix = unique()
  const personal = await apiLogin(PERSONAL)
  const email = `aluno-player-${suffix}@test.dev`
  const student = await send(personal, 'post', '/students', { name: `Aluno Player ${suffix}`, email, password: PASSWORD })
  const bench = await send(personal, 'post', '/exercises', { name: `Supino P ${suffix}`, muscleGroup: 'Peito' })
  const plank = await send(personal, 'post', '/exercises', { name: `Prancha P ${suffix}`, muscleGroup: 'Core' })
  const workouts = []
  for (const name of ['A', 'B', 'C']) {
    workouts.push(await send(personal, 'post', '/workouts', {
      studentId: student.id, name: `Treino ${name} ${suffix}`,
      exercises: [
        { exerciseId: bench.id, sets: 2, repetitions: 10, restSeconds: 30, load: 20, loadUnit: 'KG' },
        { exerciseId: plank.id, sets: 2, repetitions: 12 },
      ],
    }))
  }
  await personal.api.dispose()
  return { email, workout: workouts[0], benchName: bench.name as string, plankName: plank.name as string }
}

const box = (page: Page, selector: string) => page.locator(selector).first().evaluate(el => {
  const r = el.getBoundingClientRect()
  return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }
})

test.describe('v1.2.x — Início responsivo e Workout Player', () => {
  test('acordeões "Arquivados" e "De vínculos encerrados": abrem, ficam abertos e mostram um vazio estável', async ({ page }) => {
    const data = await setup()
    await login(page, data.email)
    for (const [name, empty] of [['Arquivados', 'Nenhum treino arquivado'], ['De vínculos encerrados', 'Nenhum treino de vínculos encerrados']]) {
      const toggle = page.getByRole('button', { name: new RegExp(name) })
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      const panel = page.getByRole('region', { name, includeHidden: true })
      // Amostra a altura do painel desde o clique (~1,2s): ela só cresce (abertura) e depois fica parada; o
      // conteúdo nunca encolhe nem troca de estado (antes: esqueleto 140px → "Nada por aqui." 85px).
      const sampling = panel.evaluate(async el => {
        const seen: number[] = []
        const until = performance.now() + 1200
        while (performance.now() < until) {
          seen.push(Math.round(el.getBoundingClientRect().height))
          await new Promise(resolve => requestAnimationFrame(resolve))
        }
        return seen
      })
      await toggle.click()
      const heights = await sampling
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(panel.getByText(empty)).toBeVisible()
      for (let i = 1; i < heights.length; i++) expect(heights[i], `altura ${i}: ${heights.join(',')}`).toBeGreaterThanOrEqual(heights[i - 1])
      const settled = heights.slice(-20)
      expect(Math.min(...settled)).toBe(Math.max(...settled))
      expect(settled[0]).toBeGreaterThan(40)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(panel.getByText(empty)).toBeVisible()
      // Fecha e reabre: o conteúdo já carregado aparece na hora.
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await toggle.click()
      await expect(panel.getByText(empty)).toBeVisible()
    }
  })

  test('desktop 1440: banner na largura da coluna, 3 atalhos alinhados e cards da mesma altura', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const data = await setup()
    await login(page, data.email)
    await expect(page.locator('a.workout-card')).toHaveCount(3)
    const column = await box(page, '.home-shortcuts')
    const banner = await box(page, '.next-workout')
    const section = await box(page, '.home-section')
    expect(banner.left).toBe(section.left)
    expect(banner.width).toBe(section.width)
    expect(column.width).toBe(section.width)
    const shortcuts = await page.locator('.home-shortcuts a').evaluateAll(links => links.map(a => { const r = a.getBoundingClientRect(); return { top: Math.round(r.top), width: Math.round(r.width) } }))
    expect(shortcuts).toHaveLength(3)
    expect(new Set(shortcuts.map(s => s.top)).size).toBe(1)
    expect(Math.max(...shortcuts.map(s => s.width)) - Math.min(...shortcuts.map(s => s.width))).toBeLessThanOrEqual(1)
    const cards = await page.locator('a.workout-card').evaluateAll(links => links.map(a => { const r = a.getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height) } }))
    for (const card of cards) {
      const sameRow = cards.filter(other => other.top === card.top)
      expect(new Set(sameRow.map(c => c.height)).size).toBe(1)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test('celular 390: "Iniciar treino" fica visível acima da navegação inferior e não cobre o último exercício', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const data = await setup()
    await login(page, data.email)
    await page.goto(`/my-workouts/${data.workout.id}`)
    const start = page.getByRole('button', { name: 'Iniciar treino' })
    await expect(start).toBeVisible()
    const nav = await box(page, '.bottom-nav')
    const button = await box(page, '.start-panel button')
    expect(button.bottom).toBeLessThanOrEqual(nav.top)
    expect(button.top).toBeGreaterThanOrEqual(0)
    // Rolando até o fim, o último exercício termina acima do painel fixo.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const lastItem = page.locator('.home-section').filter({ hasText: 'Siga a ordem' }).locator('li').last()
    const last = await lastItem.evaluate(el => Math.round(el.getBoundingClientRect().bottom))
    const panel = await box(page, '.start-panel')
    expect(last).toBeLessThanOrEqual(panel.top)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test('player: navegar não conclui, pular deixa pendente até confirmar, finalizar é idempotente e o personal não executa', async ({ page, browser }) => {
    const data = await setup()
    await login(page, data.email)
    await page.goto(`/my-workouts/${data.workout.id}`)
    await startFromDetail(page)
    // Cabeçalho: nome do treino, exercício atual e progresso; carga planejada separada.
    await expect(page.locator('.player-heading small')).toHaveText(data.workout.name)
    await expect(page.getByRole('progressbar', { name: 'Progresso do treino' })).toHaveAttribute('aria-valuenow', '0')
    await expect(page.locator('.player-dose')).toContainText('Carga planejada20 kg')

    // Navegar para frente e para trás não registra nada no servidor.
    await page.getByRole('button', { name: 'Próximo', exact: true }).click()
    await expect(playerTitle(page)).toHaveText(data.plankName)
    await page.getByRole('button', { name: 'Anterior' }).click()
    await expect(playerTitle(page)).toHaveText(data.benchName)
    const student = await apiLogin(data.email)
    const base = `/me/workouts/${data.workout.id}/execution`
    const server = await send(student, 'get', base)
    expect(server.exercises.every((item: { done: boolean; skipped: boolean; sets: unknown[] }) => !item.done && !item.skipped && item.sets.length === 0)).toBe(true)

    // "Não vou fazer" pede confirmação; cancelar mantém pendente.
    await page.getByRole('button', { name: 'Não vou fazer' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Voltar' }).click()
    await expect(page.locator('.player-setline')).toHaveText('Série 1 de 2')

    // Carga usada pode ser omitida por série (peso corporal / não informado).
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Não informar' }).click()
    await page.getByRole('button', { name: 'Salvar série 1' }).click()
    await expect(page.locator('.player-sets li').first()).toContainText('carga não informada')
    await page.getByRole('button', { name: 'Pular descanso' }).click()
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Salvar e concluir exercício' }).click()
    await expect(playerTitle(page)).toHaveText(data.plankName)
    await expect(page.locator('.player-dose')).not.toContainText('Carga planejada')
    await logExercise(page, 2)
    await expect(page.getByRole('progressbar', { name: 'Progresso do treino' })).toHaveAttribute('aria-valuenow', '2')

    // Personal não executa pelo aluno: a rota do player é só do aluno e a API recusa.
    const personalPage = await (await browser.newContext()).newPage()
    await login(personalPage, PERSONAL)
    await personalPage.goto(`/my-workouts/${data.workout.id}/play`)
    await expect(personalPage).not.toHaveURL(/\/play$/)
    await expect(personalPage.locator('.player-shell')).toHaveCount(0)
    const personal = await apiLogin(PERSONAL)
    const denied = await personal.api.post(`${base}/finish`, { headers: { ...personal.headers, 'Idempotency-Key': randomUUID() } })
    expect(denied.status()).toBe(403)
    await personal.api.dispose()
    await personalPage.context().close()

    // Duplo toque em "Finalizar": uma única sessão concluída.
    const finish = page.locator('.player-dock').getByRole('button', { name: 'Finalizar treino' })
    await finish.dblclick()
    await expect(page.getByRole('heading', { name: 'Treino concluído' })).toBeVisible()
    await expect(page.locator('.player-finish-stats')).toContainText('Séries registradas4')
    const mine = await send(student, 'get', '/me/workouts')
    expect(mine.find((entry: { id: number }) => entry.id === data.workout.id).completionCount).toBe(1)
    const history = await send(student, 'get', `/me/history?workoutId=${data.workout.id}`)
    expect(history.totalItems).toBe(1)
    // Nenhuma sessão em andamento sobrou (204).
    expect((await student.api.get(base, { headers: student.headers })).status()).toBe(204)
    await student.api.dispose()
  })
})
