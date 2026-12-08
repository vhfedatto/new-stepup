import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { API_URL } from './support/env'
import { finishInPlayer, playerTitle, startFromDetail } from './support/player'

/**
 * v0.1.2 — Treino independente. Fluxos 1 a 5 da especificação (o 6, regressão, é a suíte inteira):
 *  1. aluno sem personal monta o próprio treino (catálogo + exercício próprio, carga em kg) e executa por série;
 *  2. o que foi salvo sobrevive a recarregar a página (servidor) e o que não foi fica no aparelho, marcado;
 *  3. o histórico guarda o que foi feito naquele dia (snapshot), mesmo depois de editar o treino; correção auditada;
 *  4. compartilhamento: tudo desligado por padrão; o personal só vê o que o aluno liberar, e nunca edita;
 *  5. encerrar vínculo: acesso cai na hora, treinos prescritos ficam só leitura e duplicáveis, sessões continuam.
 * Sempre contra a API isolada (8081, banco stepup_e2e). Dados com sufixo único; nada é apagado.
 */
const PASSWORD = 'stepup123'
const PERSONAL = 'personal@stepup.dev'
const OTHER_PERSONAL = 'outro@stepup.dev'

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`
type Ctx = { api: APIRequestContext; headers: Record<string, string> }
type Account = Ctx & { email: string; username: string; name: string }

async function apiLogin(email: string): Promise<Ctx> {
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/login', { data: { email, password: PASSWORD } })
  expect(response.ok()).toBeTruthy()
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

/** Cadastro público de aluno (sem personal), como faria qualquer pessoa na tela de cadastro. */
async function registerStudent(prefix: string): Promise<Account> {
  const suffix = unique()
  const email = `${prefix}-${suffix}@test.dev`
  const username = `${prefix}${suffix}`.slice(0, 30)
  const name = `Aluno Solo ${suffix}`
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/register', {
    data: { name, email, username, password: PASSWORD, passwordConfirmation: PASSWORD, accountType: 'STUDENT' },
  })
  expect(response.status(), await response.text()).toBe(201)
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` }, email, username, name }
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

/** Personal convida pelo @username e o aluno aceita. Devolve o id do aluno na carteira do personal. */
async function link(personal: Ctx, student: Account): Promise<number> {
  const sent = await send(personal, 'post', '/link-requests', { username: student.username })
  await send(student, 'post', `/me/link-requests/${sent.id}/accept`)
  const list: { id: number; username: string }[] = await send(personal, 'get', '/students')
  const found = list.find(item => item.username === student.username)
  expect(found, 'aluno vinculado aparece na carteira do personal').toBeTruthy()
  return found!.id
}

async function catalogId(ctx: Ctx, name: string): Promise<number> {
  const list: { id: number; name: string; source?: string }[] = await send(ctx, 'get', '/me/exercises')
  const found = list.find(item => item.name === name && item.source === 'CATALOG')
  expect(found, `exercício "${name}" no catálogo global`).toBeTruthy()
  return found!.id
}

/** Treino próprio pela API + uma sessão concluída (supino 2 séries com carga). */
async function ownWorkoutWithSession(student: Account, name: string, load: number) {
  const supino = await catalogId(student, 'Supino reto com barra')
  const workout = await send(student, 'post', '/me/workouts', {
    name, exercises: [{ exerciseId: supino, sets: 2, repetitions: 10, restSeconds: 90, load, loadUnit: 'KG' }],
  })
  await send(student, 'post', `/me/workouts/${workout.id}/execution`)
  await send(student, 'put', `/me/workouts/${workout.id}/execution/exercises/1/sets/1`, { reps: 10, load, unit: 'kg' })
  await send(student, 'put', `/me/workouts/${workout.id}/execution/exercises/1/sets/2`, { reps: 8, load, unit: 'kg' })
  await send(student, 'post', `/me/workouts/${workout.id}/execution/exercises/1/complete`, {})
  await send(student, 'post', `/me/workouts/${workout.id}/execution/finish`, undefined, { 'Idempotency-Key': randomUUID() })
  return workout as { id: number; name: string }
}

const confirmDialog = (page: Page) => page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Cancelar' }) })

test.describe('v0.1.2 — treino independente', () => {
  test('fluxos 1, 2 e 3: aluno sem personal monta, executa por série, recarrega sem perder nada e corrige o histórico', async ({ page }) => {
    const student = await registerStudent('solo')
    const suffix = student.username.replace(/\D/g, '')
    const workoutName = `Treino Solo ${suffix}`
    const customName = `Prancha caseira ${suffix}`
    // Nenhum treino é criado automaticamente.
    expect(await send(student, 'get', '/me/workouts')).toHaveLength(0)

    await login(page, student.email)
    await page.goto('/my-workouts')
    await expect(page.getByText('Monte seu primeiro treino')).toBeVisible()
    await page.getByRole('link', { name: 'Criar treino' }).first().click()
    await expect(page).toHaveURL(/\/my-workouts\/new$/)

    // ---- Fluxo 1: montar o treino (catálogo global + exercício próprio)
    await page.getByLabel('Nome do treino').fill(workoutName)
    await page.getByRole('button', { name: 'Escolher exercícios' }).click()
    const picker = page.getByRole('dialog')
    await picker.getByLabel('Buscar exercício').fill('Supino reto com barra')
    await picker.getByRole('button', { name: /Supino reto com barra/ }).click()
    await picker.getByRole('button', { name: 'Adicionar 1 exercício' }).click()
    await expect(picker).toHaveCount(0)

    await page.getByRole('button', { name: 'Crie um exercício seu' }).click()
    const custom = page.getByRole('dialog').filter({ hasText: 'Novo exercício' })
    await custom.getByLabel('Nome').fill(customName)
    await custom.getByLabel('Grupo muscular').selectOption('Core')
    await custom.getByRole('button', { name: 'Criar exercício' }).click()
    await expect(custom).toHaveCount(0)

    const items = page.locator('.builder-item')
    await expect(items).toHaveCount(2)
    const supinoItem = items.filter({ hasText: 'Supino reto com barra' })
    await supinoItem.getByLabel('Repetições').fill('10')
    await supinoItem.getByLabel('Carga (opcional)').fill('40')
    await supinoItem.getByLabel('Observação (opcional)').fill('pegada média')
    // Carga inválida é barrada antes de enviar.
    await items.filter({ hasText: customName }).getByLabel('Carga (opcional)').fill('-5')
    await page.getByRole('button', { name: 'Salvar treino' }).click()
    await expect(page.getByText('A carga precisa ser maior que zero.')).toBeVisible()
    await expect(page).toHaveURL(/\/my-workouts\/new$/)
    await items.filter({ hasText: customName }).getByLabel('Carga (opcional)').fill('')
    await page.getByRole('button', { name: 'Salvar treino' }).click()
    await expect(page).toHaveURL(/\/my-workouts\/\d+$/)
    await expect(page.getByText('Treino criado.')).toBeVisible()
    await expect(page.locator('.origin-badge').first()).toHaveText('Meu treino')
    const workoutId = Number(page.url().split('/').pop())

    // ---- Execução por série (v1.2.x: Workout Player)
    await startFromDetail(page)
    await expect(playerTitle(page)).toHaveText('Supino reto com barra')
    await expect(page.locator('.player-heading strong')).toHaveText('Exercício 1 de 2')
    // Carga planejada aparece separada da carga usada.
    await expect(page.locator('.player-dose')).toContainText('Carga planejada40 kg')
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    // A carga planejada (40 kg) vem preenchida; a 1ª série foi mais pesada, com RPE e RIR.
    const load = page.getByRole('textbox', { name: 'Carga', exact: true })
    await expect(page.getByLabel('Repetições')).toHaveValue('10')
    await expect(load).toHaveValue('40')
    await load.fill('42,5')
    await page.getByRole('button', { name: 'Informar esforço (RPE/RIR)' }).click()
    await page.getByLabel('RPE (opcional)').fill('8')
    await page.getByLabel('RIR (opcional)').fill('2')
    await page.getByRole('button', { name: 'Salvar série 1' }).click()
    // Descanso prescrito (60s, padrão do montador) começa sozinho entre as séries.
    const timerLabel = page.locator('.player-dock .player-timer-label')
    await expect(timerLabel).toHaveText('Descanso')

    // ---- Fluxo 2: recarregar (o app fechou no meio do treino, durante o descanso)
    await page.reload()
    await expect(playerTitle(page)).toHaveText('Supino reto com barra')
    await expect(timerLabel).toHaveText(/^Descanso/)
    await expect(page.locator('.player-sets li')).toHaveCount(1)
    await expect(page.locator('.player-sets li').first()).toContainText('42,5 kg')
    // Na API, só a série realmente salva existe (sem duração: foi registrada sem cronômetro).
    const running = await send(student, 'get', `/me/workouts/${workoutId}/execution`)
    expect(running.exercises[0].sets).toHaveLength(1)
    expect(running.exercises[0].sets[0]).toMatchObject({ setNumber: 1, reps: 10, load: 42.5, unit: 'KG', rpe: 8, rir: 2 })
    expect(running.exercises[0].sets[0].durationSeconds ?? null).toBeNull()
    await page.getByRole('button', { name: 'Pular descanso' }).click()

    // 2ª série: a carga sugerida é a que acabou de usar; voltou para 40 kg e saíram 9 reps.
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await expect(load).toHaveValue('42,5')
    await load.fill('40')
    await page.getByLabel('Repetições').fill('9')
    await page.getByRole('button', { name: 'Salvar série 2' }).click()
    await page.getByRole('button', { name: 'Pular descanso' }).click()
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    await expect(load).toHaveValue('40')
    await page.getByRole('button', { name: 'Salvar e concluir exercício' }).click()

    // O exercício próprio fica para outro dia (não feito; confirmação antes).
    await expect(playerTitle(page)).toHaveText(customName)
    await expect(page.locator('.player-dose')).not.toContainText('Carga planejada')
    await page.getByRole('button', { name: 'Não vou fazer' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Marcar como não feito' }).click()
    await expect(page.locator('.player-setline')).toHaveText('Não feito nesta sessão')

    await finishInPlayer(page)
    // Volume = 42,5×10 + 40×9 + 40×10 = 1.185 kg (só séries com carga informada).
    await expect(page.locator('.player-finish-stats')).toContainText('Volume1.185 kg')
    await expect(page.locator('.player-finish')).toContainText('1 exercício marcado como não feito')

    // ---- Fluxo 3: editar o treino depois NÃO muda o que foi feito naquele dia
    await page.goto(`/my-workouts/${workoutId}/edit`)
    await page.getByLabel('Nome do treino').fill(`${workoutName} v2`)
    await page.locator('.builder-item').filter({ hasText: 'Supino reto com barra' }).getByLabel('Carga (opcional)').fill('50')
    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page.getByText('Treino atualizado.')).toBeVisible()

    await page.goto('/my-history')
    const entry = page.locator('.history-item').filter({ hasText: workoutName }).first()
    await expect(entry).toContainText('Meu treino')
    await expect(entry).not.toContainText(`${workoutName} v2`)
    await expect(entry).toContainText('1 de 2 exercícios · 1 pulado')
    await entry.click()
    await expect(page).toHaveURL(/\/my-history\/\d+$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(workoutName)
    const rows = page.locator('.sets-table tbody tr')
    await expect(rows.nth(0)).toContainText('42,5 kg')
    await expect(rows.nth(1)).toContainText('40 kg')
    await expect(page.getByText('planejado 3 × 10 · 40 kg')).toBeVisible()

    // Correção auditada: valor anterior, novo, motivo, autor e data.
    await page.getByRole('button', { name: 'Corrigir série 2 de Supino reto com barra' }).click()
    const fix = page.getByRole('dialog')
    await fix.getByLabel('Repetições').fill('8')
    await fix.getByRole('button', { name: 'Salvar correção' }).click()
    await expect(fix.getByRole('alert')).toContainText('motivo')
    await fix.getByLabel('Motivo da correção').fill('anotei errado')
    await fix.getByRole('button', { name: 'Salvar correção' }).click()
    await expect(fix).toHaveCount(0)
    const correction = page.locator('.corrections li').first()
    await expect(correction).toContainText('série 2')
    await expect(correction).toContainText('Antes: 9 reps · 40 kg')
    await expect(correction).toContainText('Depois: 8 reps · 40 kg')
    await expect(correction).toContainText('Motivo: anotei errado')
    await expect(rows.nth(1)).toContainText('8')

    // Depois de um F5, tudo continua lá (persistido, não só na tela).
    await page.reload()
    await expect(page.locator('.corrections li')).toHaveCount(1)

    // Duplicar, arquivar e restaurar; excluir só a cópia (sem histórico).
    await page.goto(`/my-workouts/${workoutId}`)
    await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Duplicar' }).click()
    await expect(page.getByText('Cópia criada.')).toBeVisible()
    await page.getByRole('button', { name: 'Excluir' }).click()
    await confirmDialog(page).getByRole('button', { name: 'Excluir' }).click()
    await expect(page).toHaveURL(/\/my-workouts$/)
    await expect(page.getByText(`"${workoutName} v2 (cópia)" foi excluído.`)).toBeVisible()

    await page.goto(`/my-workouts/${workoutId}`)
    await page.getByRole('button', { name: 'Arquivar' }).click()
    await confirmDialog(page).getByRole('button', { name: 'Arquivar' }).click()
    await expect(page).toHaveURL(/\/my-workouts$/)
    await expect(page.getByText('Monte seu primeiro treino')).toBeVisible()
    await page.getByRole('button', { name: /Arquivados/ }).click()
    await page.locator('.other-workouts').getByText(`${workoutName} v2`).click()
    await expect(page.getByText('Treino arquivado: restaure para voltar a executar.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Restaurar' }).click()
    await expect(page.getByText('Treino restaurado.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
    await student.api.dispose()
  })

  test('fluxo 4: compartilhamento desligado por padrão; o personal só vê o que o aluno liberar e nunca edita', async ({ browser }) => {
    const student = await registerStudent('share')
    const workout = await ownWorkoutWithSession(student, `Treino Compartilhado ${unique()}`, 50)
    const other = await apiLogin(OTHER_PERSONAL)
    const studentId = await link(other, student)

    // Tudo desligado por padrão (API).
    const links = await send(student, 'get', '/me/links')
    expect(links[0].training).toEqual({ independentWorkouts: false, history: false, metrics: false })
    expect(links[0].anamnesisHistory).toBe(false)

    const personalPage = await (await browser.newContext()).newPage()
    await login(personalPage, OTHER_PERSONAL)
    await personalPage.goto(`/students/${studentId}`)
    await personalPage.getByRole('button', { name: /^Treinos/ }).click()
    await expect(personalPage.getByText('O aluno não compartilhou os treinos que ele mesmo criou.')).toBeVisible()
    await personalPage.getByRole('button', { name: /^Histórico/ }).click()
    await expect(personalPage.getByText('Mostrando só as sessões dos treinos que você prescreveu.')).toBeVisible()
    await expect(personalPage.locator('.history-item')).toHaveCount(0)

    // O aluno libera treinos próprios e histórico no Perfil.
    const studentPage = await (await browser.newContext()).newPage()
    await login(studentPage, student.email)
    await studentPage.goto('/my-profile')
    await studentPage.getByRole('button', { name: /^Profissionais/ }).click()
    const card = studentPage.locator('.link-card').filter({ hasText: 'Outro Personal' })
    for (const name of [/Ver meus treinos próprios/, /Ver meu histórico completo/, /Ver cargas e métricas/]) {
      await expect(card.getByRole('switch', { name })).not.toBeChecked()
    }
    await card.getByRole('switch', { name: /Ver meus treinos próprios/ }).click()
    await expect(card.getByRole('switch', { name: /Ver meus treinos próprios/ })).toBeChecked()
    await expect(card.getByRole('switch', { name: /Ver meus treinos próprios/ })).toBeEnabled()
    await card.getByRole('switch', { name: /Ver meu histórico completo/ }).click()
    await expect(card.getByRole('switch', { name: /Ver meu histórico completo/ })).toBeChecked()
    await expect(card.getByRole('switch', { name: /Ver meu histórico completo/ })).toBeEnabled()
    await studentPage.reload()
    await studentPage.getByRole('button', { name: /^Profissionais/ }).click()
    await expect(studentPage.locator('.link-card').filter({ hasText: 'Outro Personal' }).getByRole('switch', { name: /Ver meu histórico completo/ })).toBeChecked()

    // Agora o personal vê (só leitura) o treino próprio e a sessão, com carga.
    await personalPage.reload()
    await personalPage.getByRole('button', { name: /^Treinos/ }).click()
    await expect(personalPage.locator('.shared-workouts').getByText(workout.name)).toBeVisible()
    await personalPage.getByRole('button', { name: /^Histórico/ }).click()
    const session = personalPage.locator('.history-item').filter({ hasText: workout.name })
    await expect(session).toContainText('Meu treino')
    await session.click()
    await expect(personalPage).toHaveURL(new RegExp(`/students/${studentId}/history/\\d+$`))
    await expect(personalPage.locator('.sets-table tbody tr').first()).toContainText('50 kg')
    await expect(personalPage.getByRole('button', { name: /Corrigir/ })).toHaveCount(0)

    // Nunca edita o treino próprio do aluno, nem pela API.
    const own = await send(other, 'post', '/exercises', { name: `Exercício do personal ${unique()}`, muscleGroup: 'Peito' })
    const attempt = await other.api.put(`/workouts/${workout.id}`, {
      headers: other.headers, data: { studentId, name: 'Invadido', exercises: [{ exerciseId: own.id, sets: 3, repetitions: 10 }] },
    })
    expect([403, 404]).toContain(attempt.status())
    const after = await send(student, 'get', `/me/workouts/${workout.id}`)
    expect(after.name).toBe(workout.name)

    await other.api.dispose()
    await student.api.dispose()
  })

  test('fluxo 5: encerrar vínculo corta o acesso, preserva o histórico e deixa o prescrito só leitura e duplicável', async ({ page }) => {
    const student = await registerStudent('fim')
    const personal = await apiLogin(PERSONAL)
    const studentId = await link(personal, student)
    const exercise = await send(personal, 'post', '/exercises', { name: `Leg press P ${unique()}`, muscleGroup: 'Pernas' })
    const prescribed = await send(personal, 'post', '/workouts', {
      studentId, name: `Treino Prescrito ${unique()}`,
      exercises: [{ exerciseId: exercise.id, sets: 2, repetitions: 12, restSeconds: 60 }],
    })
    // O aluno treina o prescrito uma vez.
    await send(student, 'post', `/me/workouts/${prescribed.id}/execution`)
    await send(student, 'put', `/me/workouts/${prescribed.id}/execution/exercises/1`, { reps: [12, 12] })
    await send(student, 'post', `/me/workouts/${prescribed.id}/execution/finish`, undefined, { 'Idempotency-Key': randomUUID() })
    // Libera algo para provar que o novo vínculo NÃO herda.
    const [current] = await send(student, 'get', '/me/links')
    await send(student, 'put', `/me/links/${current.id}/permissions`, {
      canViewMeasurements: true, canEditMeasurements: false,
      training: { independentWorkouts: true, history: true, metrics: true },
    })

    await login(page, student.email)
    await page.goto('/my-profile')
    await page.getByRole('button', { name: /^Profissionais/ }).click()
    const card = page.locator('.link-card').filter({ hasText: 'Personal Demo' })
    await card.getByRole('button', { name: 'Encerrar vínculo' }).click()
    // Confirmação antes; cancelar não encerra.
    await confirmDialog(page).getByRole('button', { name: 'Cancelar' }).click()
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Encerrar vínculo' }).click()
    await confirmDialog(page).getByRole('button', { name: 'Encerrar vínculo' }).click()
    await expect(page.locator('.link-card').filter({ hasText: 'Personal Demo' })).toHaveCount(0)

    // Acesso do personal cai na hora.
    const denied = await personal.api.get(`/students/${studentId}`, { headers: personal.headers })
    expect(denied.status()).toBe(404)

    // O prescrito sai da lista ativa e vai para "De vínculos encerrados", só leitura.
    await page.goto('/my-workouts')
    await expect(page.getByText('Monte seu primeiro treino')).toBeVisible()
    await page.getByRole('button', { name: /De vínculos encerrados/ }).click()
    await page.locator('.other-workouts').getByText(prescribed.name).click()
    await expect(page.getByText('Vínculo encerrado: este treino fica só para consulta. Duplique para continuar usando.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Duplicar' }).click()
    await expect(page.getByText('Cópia criada.')).toBeVisible()
    await expect(page.locator('.origin-badge').first()).toHaveText('Meu treino')
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()

    // A sessão feita no prescrito continua no histórico do aluno, com a autoria original.
    await page.goto('/my-history')
    const old = page.locator('.history-item').filter({ hasText: prescribed.name })
    await expect(old).toContainText('Prescrito por Personal Demo')

    // Novo vínculo (novo convite) começa sem nenhuma permissão.
    await link(personal, student)
    const [relinked] = await send(student, 'get', '/me/links')
    expect(relinked.canViewMeasurements).toBe(false)
    expect(relinked.training).toEqual({ independentWorkouts: false, history: false, metrics: false })
    await personal.api.dispose()
    await student.api.dispose()
  })
})
