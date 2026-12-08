import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { API_URL } from './support/env'
import { finishInPlayer, logExercise } from './support/player'

/**
 * v0.1.9/v1.2.x — execução guiada no Workout Player (confirmação em um toque, ajuste, correção), descanso, Início orientado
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

/** v1.2.x: a execução acontece no Workout Player (/my-workouts/:id/play). */
const timer = (page: Page) => page.getByRole('timer')
const timerLabel = (page: Page) => page.locator('.player-dock .player-timer-label')
const exerciseTitle = (page: Page) => page.locator('#player-exercise-name')

test.describe('v0.1.9 — experiência do aluno e acompanhamento', () => {
  test('player: cronômetro da série, descanso automático com pausar/retomar/reiniciar/pular e nada começa sozinho', async ({ page }) => {
    const data = await setup(unique())
    // Treino já iniciado (pela API): o Início oferece "Continuar treino" e abre o player.
    const studentApi = await apiLogin(data.email)
    await send(studentApi, 'post', `/me/workouts/${data.workout.id}/execution`)

    await page.clock.install()
    await login(page, data.email)
    const resume = page.locator('.next-workout.is-running')
    await expect(resume).toContainText('Continuar treino')
    await resume.click()
    await expect(page).toHaveURL(new RegExp(`/my-workouts/${data.workout.id}/play$`))
    await expect(exerciseTitle(page)).toHaveText(data.squatName)
    // A partir daqui o relógio da página só anda quando o teste mandar (runFor).
    await page.clock.pauseAt(Date.now() + 1_000)

    // Cronômetro progressivo da série: só começa no toque e pausa de verdade.
    await expect(timer(page)).toHaveText('00:00')
    await page.getByRole('button', { name: 'Iniciar série 1' }).click()
    await page.clock.runFor(5_000)
    await expect(timer(page)).toHaveText('00:05')
    await page.getByRole('button', { name: 'Pausar', exact: true }).click()
    await page.clock.runFor(30_000)
    await expect(timer(page)).toHaveText('00:05')
    await page.getByRole('button', { name: 'Retomar', exact: true }).click()
    await page.clock.runFor(3_000)
    await page.getByRole('button', { name: 'Concluir série' }).click()

    // Registro: valores prescritos preenchidos; o cronômetro não grava nada sozinho.
    await expect(page.getByLabel('Repetições')).toHaveValue('10')
    await page.getByRole('button', { name: 'Salvar série 1' }).click()

    // Descanso prescrito (60s) começa sozinho, regressivo, pelo relógio.
    await expect(timerLabel(page)).toHaveText('Descanso')
    await expect(timer(page)).toHaveText('01:00')
    await page.clock.runFor(5_000)
    await expect(timer(page)).toHaveText('00:55')
    await page.getByRole('button', { name: 'Pausar', exact: true }).click()
    await page.clock.runFor(10_000)
    await expect(timer(page)).toHaveText('00:55')
    await page.getByRole('button', { name: 'Retomar', exact: true }).click()
    await page.clock.runFor(15_000)
    await expect(timer(page)).toHaveText('00:40')
    await page.getByRole('button', { name: 'Reiniciar' }).click()
    await expect(timer(page)).toHaveText('01:00')
    await page.getByRole('button', { name: 'Pular descanso' }).click()
    await expect(timerLabel(page)).toHaveText('Série 2 de 3')
    await expect(timer(page)).toHaveText('00:00')

    // A série gravada tem a duração medida (8s = 5 + 3, sem o tempo pausado).
    const base = `/me/workouts/${data.workout.id}/execution`
    let server = await (await studentApi.api.get(base, { headers: studentApi.headers })).json()
    expect(server.exercises[0].sets).toHaveLength(1)
    expect(server.exercises[0].sets[0]).toMatchObject({ setNumber: 1, reps: 10, durationSeconds: 8 })

    // Série 2 sem cronômetro; sair do player com o descanso correndo e voltar depois que ele terminou.
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Salvar série 2' }).click()
    await expect(timerLabel(page)).toHaveText('Descanso')
    await page.getByRole('link', { name: 'Sair do player (o progresso fica salvo)' }).click()
    await expect(page.locator('.running-card')).toContainText('0 de 2 exercícios resolvidos')
    await page.clock.runFor(120_000)
    await page.locator('.running-card').getByRole('link', { name: 'Continuar treino' }).click()
    await expect(timerLabel(page)).toHaveText('Descanso encerrado')
    await expect(timer(page)).toHaveText('00:00')
    // Nada começou nem foi registrado sozinho: a série 3 espera o toque do aluno.
    await expect(page.locator('.player-setline')).toHaveText('Série 3 de 3')
    await expect(page.getByRole('button', { name: 'Iniciar série 3' })).toBeVisible()
    server = await (await studentApi.api.get(base, { headers: studentApi.headers })).json()
    expect(server.exercises[0].sets).toHaveLength(2)
    expect(server.exercises[0].sets[1].durationSeconds ?? null).toBeNull()
    expect(server.exercises[0].done).toBe(false)
    await studentApi.api.dispose()

    // Última série: o mesmo toque salva e conclui; o player segue para o próximo exercício (descanso livre).
    await page.getByRole('button', { name: 'Iniciar série 3' }).click()
    await page.clock.runFor(2_000)
    await page.getByRole('button', { name: 'Concluir série' }).click()
    await page.getByRole('button', { name: 'Salvar e concluir exercício' }).click()
    await expect(page.locator('.player-toast')).toContainText(`${data.squatName} concluído · 3 séries`)
    await expect(exerciseTitle(page)).toHaveText(data.rowName)
    await expect(page.locator('.player-dose')).toContainText('Livre')

    // Finaliza e confere o histórico: tempo real só nas séries cronometradas (a 2ª foi sem cronômetro).
    await logExercise(page, 2)
    await finishInPlayer(page)
    await expect(page.locator('.player-finish-stats')).toContainText('Tempo cronometrado00:10')
    await expect(page.locator('.player-finish-stats')).toContainText('2 de 5 séries')
    await page.getByRole('link', { name: 'Ver detalhe da sessão' }).click()
    const squatRows = page.locator('.execution-exercises > li').filter({ hasText: data.squatName }).locator('.sets-table tbody tr')
    await expect(page.locator('.execution-exercises > li').filter({ hasText: data.squatName }).locator('thead')).toContainText('Tempo')
    await expect(squatRows.nth(0)).toContainText('00:08')
    await expect(squatRows.nth(1)).toContainText('—')
    await expect(squatRows.nth(2)).toContainText('00:02')
    await expect(page.locator('.execution-exercises > li').filter({ hasText: data.rowName }).locator('thead')).not.toContainText('Tempo')
  })

  test('player: ajustar repetições, navegar sem concluir, corrigir, retomar pelo Início e finalizar', async ({ page }) => {
    const data = await setup(unique())
    await login(page, data.email)

    // Início: ação principal leva ao treino; atalhos para evolução e ficha.
    await expect(page.locator('.next-workout')).toContainText(data.workout.name)
    await expect(page.getByRole('link', { name: /Minha evolução/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ficha física/ })).toBeVisible()
    await page.locator('.next-workout').click()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await expect(page).toHaveURL(/\/play$/)
    await expect(page.locator('.player-heading strong')).toHaveText('Exercício 1 de 2')

    // Navegar não conclui nada: "Próximo" mostra o 2º e "Anterior" volta, o 1º continua pendente.
    await page.getByRole('button', { name: 'Próximo', exact: true }).click()
    await expect(exerciseTitle(page)).toHaveText(data.rowName)
    await page.getByRole('button', { name: 'Anterior' }).click()
    await expect(exerciseTitle(page)).toHaveText(data.squatName)
    await expect(page.locator('.player-setline')).toHaveText('Série 1 de 3')

    // Confirmação em um toque por série (prescrito já preenchido).
    for (const set of [1, 2, 3]) {
      await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
      await page.getByRole('button', { name: set === 3 ? 'Salvar e concluir exercício' : `Salvar série ${set}` }).click()
      if (set < 3) await page.getByRole('button', { name: 'Pular descanso' }).click()
    }
    await expect(exerciseTitle(page)).toHaveText(data.rowName)

    // Fiz diferente: + uma repetição na série 1.
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Uma repetição a mais' }).click()
    await expect(page.getByLabel('Repetições')).toHaveValue('13')
    await page.getByRole('button', { name: 'Salvar série 1' }).click()
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await page.getByRole('button', { name: 'Salvar e concluir exercício' }).click()
    await expect(page.locator('.player-setline')).toHaveText('Concluído · 2 séries')
    await expect(page.locator('.player-sets')).toContainText('13 reps')

    // Correção explícita de um exercício já registrado.
    await page.getByRole('button', { name: 'Corrigir séries' }).click()
    const sheet = page.getByRole('dialog', { name: `Séries de ${data.rowName}` })
    await sheet.getByRole('button', { name: 'Corrigir' }).click()
    await sheet.getByLabel('Série 2').fill('9')
    await sheet.getByRole('button', { name: 'Salvar correção' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(page.locator('.player-sets li').nth(1)).toContainText('9 reps')

    // Sair e voltar pelo Início: "Continuar treino" (dado do servidor) abre o player no mesmo ponto.
    await page.getByRole('link', { name: 'Sair do player (o progresso fica salvo)' }).click()
    await page.getByRole('link', { name: 'Meus treinos' }).first().click()
    const resume = page.locator('.next-workout.is-running')
    await expect(resume).toContainText('Continuar treino')
    await expect(resume).toContainText('2 de 2 exercícios registrados')
    await resume.click()
    await expect(exerciseTitle(page)).toHaveText(data.rowName)

    // Finalizar: idempotente no servidor; a tela final mostra só números reais.
    await page.locator('.player-dock').getByRole('button', { name: 'Finalizar treino' }).click()
    await expect(page.getByRole('heading', { name: 'Treino concluído' })).toBeVisible()
    const stats = page.locator('.player-finish-stats')
    await expect(stats).toContainText('Exercícios feitos2 de 2')
    await expect(stats).toContainText('Séries registradas5')
    await expect(stats).not.toContainText(/caloria|kcal/i)
    await page.getByRole('link', { name: 'Ver detalhe da sessão' }).click()
    await expect(page).toHaveURL(/\/my-history\/\d+$/)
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
