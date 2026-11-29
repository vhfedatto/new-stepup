import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { API_URL } from './support/env'

/**
 * v0.1.9 — execução guiada (confirmação em um toque, ajuste, correção), descanso opcional, Início orientado
 * à ação, comparação entre sessões e acompanhamento do personal. Preparação pela API; dados com sufixo único.
 * O relógio do navegador é controlado (page.clock) para testar o descanso sem esperas reais.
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

async function send(ctx: Ctx, method: 'post' | 'put', path: string, data?: unknown, extra: Record<string, string> = {}) {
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

/** Cria aluno + 2 exercícios + treino (agachamento 3×10 com 60s; remada 2×12, descanso livre). */
async function setup(suffix: string) {
  const personal = await apiLogin(PERSONAL)
  const email = `aluno-guiado-${suffix}@test.dev`
  const student = await send(personal, 'post', '/students', { name: `Aluno Guiado ${suffix}`, email, password: PASSWORD })
  const squat = await send(personal, 'post', '/exercises', { name: `Agachamento G ${suffix}`, muscleGroup: 'Pernas' })
  const row = await send(personal, 'post', '/exercises', { name: `Remada G ${suffix}`, muscleGroup: 'Costas' })
  const workout = await send(personal, 'post', '/workouts', {
    studentId: student.id, name: `Treino Guiado ${suffix}`,
    exercises: [{ exerciseId: squat.id, sets: 3, repetitions: 10, restSeconds: 60 }, { exerciseId: row.id, sets: 2, repetitions: 12 }],
  })
  await personal.api.dispose()
  return { email, student, workout, squatName: squat.name as string, rowName: row.name as string }
}

const exerciseItem = (page: Page, name: string) => page.locator('.exec-item').filter({ hasText: name })

test.describe('v0.1.9 — experiência do aluno e acompanhamento', () => {
  test('descanso opcional: iniciar, pausar, retomar, reiniciar, pular e sair da tela sem concluir nada', async ({ page }) => {
    const data = await setup(unique())
    // Treino já iniciado (pela API): a tela retoma a execução do servidor.
    const studentApi = await apiLogin(data.email)
    await send(studentApi, 'post', `/me/workouts/${data.workout.id}/execution`)
    await studentApi.api.dispose()

    await page.clock.install()
    await login(page, data.email)
    await page.locator('.next-workout.is-running').click()
    await expect(page.getByText('0 de 2 exercícios feitos')).toBeVisible()
    // A partir daqui o relógio da página só anda quando o teste mandar (runFor).
    await page.clock.pauseAt(Date.now() + 1_000)

    // Usa o descanso prescrito (60s) e conta pelo relógio.
    await page.getByRole('button', { name: 'Iniciar descanso' }).click()
    const clock = page.getByRole('timer')
    await expect(clock).toHaveText('1:00')
    await page.clock.runFor(5_000)
    await expect(clock).toHaveText('0:55')
    await page.getByRole('button', { name: 'Pausar descanso' }).click()
    await page.clock.runFor(10_000)
    await expect(clock).toHaveText('0:55')
    await page.getByRole('button', { name: 'Retomar descanso' }).click()
    await page.clock.runFor(15_000)
    await expect(clock).toHaveText('0:40')
    await page.getByRole('button', { name: 'Reiniciar descanso' }).click()
    await expect(clock).toHaveText('1:00')
    await page.getByRole('button', { name: 'Pular descanso' }).click()
    await expect(clock).toHaveCount(0)

    // Sair da tela com o descanso correndo: ao voltar ele continuou pelo relógio e terminou; nada foi concluído sozinho.
    await page.getByRole('button', { name: 'Iniciar descanso' }).click()
    await page.getByRole('link', { name: 'Meus treinos' }).first().click()
    await expect(page).toHaveURL(/\/my-workouts$/)
    await page.clock.runFor(61_000)
    await page.locator('.next-workout.is-running').click()
    await expect(page.getByText('Descanso encerrado', { exact: true })).toBeVisible()
    await expect(page.getByText('0 de 2 exercícios feitos')).toBeVisible()
    await page.getByRole('button', { name: 'Fechar descanso' }).click()
    await expect(page.getByRole('button', { name: 'Iniciar descanso' })).toBeVisible()
    // O descanso não bloqueia: dá para concluir o exercício com ele correndo.
    await page.getByRole('button', { name: 'Iniciar descanso' }).click()
    await exerciseItem(page, data.squatName).getByRole('button', { name: 'Concluir como prescrito' }).click()
    await expect(page.getByText('1 de 2 exercícios feitos')).toBeVisible()
  })

  test('execução guiada: um toque, ajustar, corrigir, retomar pelo Início e finalizar', async ({ page }) => {
    const data = await setup(unique())
    await login(page, data.email)

    // Início: ação principal leva direto ao treino; atalhos para evolução e ficha.
    await expect(page.locator('.next-workout')).toContainText(data.workout.name)
    await expect(page.getByRole('link', { name: /Minha evolução/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ficha física/ })).toBeVisible()
    await page.locator('.next-workout').click()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()

    const squat = exerciseItem(page, data.squatName)
    await expect(squat).toContainText('Agora')
    await expect(squat).toContainText('Exercício 1 de 2')

    // Um toque: feito como prescrito. O próximo vira o atual.
    await squat.getByRole('button', { name: 'Concluir como prescrito' }).click()
    await expect(page.getByText('1 de 2 exercícios feitos')).toBeVisible()
    await expect(squat).toContainText('Feito: 10 · 10 · 10 reps')
    const row = exerciseItem(page, data.rowName)
    await expect(row).toContainText('Agora')
    // Descanso livre: o aluno escolhe um tempo, se quiser.
    await expect(page.getByRole('group', { name: 'Iniciar descanso de' })).toBeVisible()

    // Fiz diferente: + uma repetição na série 1.
    await row.getByRole('button', { name: 'Fiz diferente · ajustar' }).click()
    await row.getByRole('button', { name: 'Mais uma repetição na 1ª série' }).click()
    await expect(row.getByLabel('Série 1')).toHaveValue('13')
    await row.getByRole('button', { name: 'Registrar exercício' }).click()
    await expect(page.getByText('2 de 2 exercícios feitos')).toBeVisible()
    await expect(row).toContainText('Feito: 13 · 12 reps')

    // Correção explícita de um exercício já registrado.
    await row.locator('.exec-head').click()
    await row.getByRole('button', { name: 'Corrigir' }).click()
    await row.getByLabel('Série 2').fill('9')
    await row.getByRole('button', { name: 'Salvar correção' }).click()
    await expect(row).toContainText('Feito: 13 · 9 reps')

    // Início mostra o treino em andamento como ação principal (dado do servidor).
    await page.getByRole('link', { name: 'Meus treinos' }).first().click()
    const resume = page.locator('.next-workout.is-running')
    await expect(resume).toContainText('Continuar treino')
    await expect(resume).toContainText('2 de 2 exercícios registrados')
    await resume.click()
    await page.getByRole('button', { name: 'Finalizar treino' }).click()
    await expect(page.getByRole('status')).toContainText('Treino concluído!')
    await expect(page.locator('.finish-summary')).toContainText('2 de 2')
    await expect(page.locator('.finish-summary')).toContainText('1 exercício diferente do prescrito')
  })

  test('evolução: comparação neutra entre a sessão anterior e a mais recente, com histórico', async ({ page }) => {
    const data = await setup(unique())
    const studentApi = await apiLogin(data.email)
    const base = `/me/workouts/${data.workout.id}/execution`
    for (const rowReps of [[13, 9], [12, 12]]) {
      await send(studentApi, 'post', base)
      await send(studentApi, 'put', `${base}/exercises/1`, { reps: [10, 10, 10] })
      await send(studentApi, 'put', `${base}/exercises/2`, { reps: rowReps })
      await send(studentApi, 'post', `${base}/finish`, undefined, { 'Idempotency-Key': randomUUID() })
    }
    await studentApi.api.dispose()

    await login(page, data.email)
    await page.goto('/my-evolution')
    await page.getByLabel('Exercício').selectOption({ label: `${data.rowName} · Costas` })
    const compare = page.locator('.evo-compare').filter({ hasText: 'Sessão anterior' })
    await expect(compare).toContainText('13 · 9')
    await expect(compare).toContainText('2 × 12')
    await expect(compare).toContainText('+2 reps')
    await expect(page.getByRole('img', { name: new RegExp(`Total de repetições de ${data.rowName}`) })).toBeVisible()
    await expect(page.locator('.evo-history')).toContainText('Histórico de sessões (2)')
    await expect(page.locator('.evo-highlight').first()).toContainText('com treino concluído')
  })

  test('personal: visão geral com indicadores reais, filtro de atividade, ficha e isolamento', async ({ browser }) => {
    const data = await setup(unique())
    // Aluno começa o treino e registra 1 de 2 (fica em andamento).
    const studentApi = await apiLogin(data.email)
    await send(studentApi, 'post', `/me/workouts/${data.workout.id}/execution`)
    await send(studentApi, 'put', `/me/workouts/${data.workout.id}/execution/exercises/1`, { reps: [10, 10, 10] })
    await studentApi.api.dispose()

    const personal = await (await browser.newContext()).newPage()
    await login(personal, PERSONAL)
    await personal.goto(`/students/${data.student.id}`)
    const attention = personal.locator('.attention-list')
    await expect(attention).toContainText(`Treino em andamento: ${data.workout.name}`)
    await expect(attention).toContainText('1 de 2 exercícios registrados')
    await expect(attention).toContainText('Nenhum treino concluído ainda')
    await expect(attention).toContainText('Ficha sem medidas')
    await expect(attention).toContainText('Histórico insuficiente para comparação')

    // Registrar a primeira medida pela Ficha (vínculo CREATED: pode editar) tira o aviso.
    await personal.getByRole('button', { name: /Ficha sem medidas/ }).click()
    await expect(personal).toHaveURL(/tab=ficha/)
    // v1.1.1: formulário em diálogo (resumo → Registrar → diálogo).
    await personal.getByRole('button', { name: 'Registrar medida' }).click()
    const dialog = personal.getByRole('dialog', { name: 'Registrar medida' })
    await dialog.getByLabel('Peso (kg)').fill('72')
    await dialog.getByRole('button', { name: 'Registrar medida' }).click()
    await expect(personal.getByText('Medida registrada.')).toBeVisible()
    await expect(personal.locator('.ficha-status')).toContainText('registrada por Personal Demo')
    await personal.getByRole('button', { name: 'Visão geral' }).click()
    await expect(attention).not.toContainText('Ficha sem medidas')

    // Lista de alunos: filtro "Treino em andamento" (dado do servidor).
    await personal.goto('/students')
    await personal.getByRole('button', { name: /Treino em andamento/ }).click()
    const row = personal.locator('article.student-row').filter({ hasText: `Aluno Guiado` }).filter({ hasText: data.email })
    await expect(row).toBeVisible()
    await expect(row.locator('.activity-tag')).toHaveText('Treino em andamento')

    // Aluno vê quem tem acesso às medidas e a autoria do registro.
    const student = await (await browser.newContext()).newPage()
    await login(student, data.email)
    await student.getByRole('link', { name: /Ficha física/ }).click()
    await expect(student.locator('.ficha-access')).toContainText('Visível para Personal Demo')
    await expect(student.locator('.measure-list li').first()).toContainText('por Personal Demo')

    // Isolamento: outro personal não acessa a evolução nem o perfil deste aluno.
    const other = await apiLogin(OTHER_PERSONAL)
    for (const path of [`/students/${data.student.id}/evolution`, `/students/${data.student.id}/workouts`, `/students/${data.student.id}/profile`]) {
      const response = await other.api.get(path, { headers: other.headers })
      expect(response.status(), path).toBe(404)
    }
    await other.api.dispose()

    for (const page of [personal, student]) await page.context().close()
  })
})
