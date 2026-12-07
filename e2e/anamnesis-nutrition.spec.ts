import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { API_URL } from './support/env'

/**
 * v1.2.0 / v0.1.1 — anamnese por etapas (rascunho no servidor, retomada após recarregar), perfil
 * NUTRITIONIST, vínculo por @username e permissões por escopo. Banco E2E isolado (API 8081).
 */
const PASSWORD = 'stepup123'
const PERSONAL = 'personal@stepup.dev'
const NUTRI = 'nutri@stepup.dev'
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`
type Ctx = { api: APIRequestContext; headers: Record<string, string> }

async function apiLogin(email: string): Promise<Ctx> {
  const api = await playwrightRequest.newContext({ baseURL: API_URL })
  const response = await api.post('/auth/login', { data: { email, password: PASSWORD } })
  expect(response.ok()).toBeTruthy()
  const { token } = await response.json()
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

async function call(ctx: Ctx, method: 'get' | 'post' | 'put', path: string, data?: unknown) {
  const response = await ctx.api[method](path, { data, headers: ctx.headers })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy()
  return response.status() === 204 ? null : response.json()
}

async function login(page: Page, email: string, home: RegExp) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(home)
}

async function newStudent() {
  const suffix = unique()
  const personal = await apiLogin(PERSONAL)
  const email = `aluno-anamnese-${suffix}@test.dev`
  const created = await call(personal, 'post', '/students', { name: `Aluno Anamnese ${suffix}`, email, password: PASSWORD, weightKg: 70, heightCm: 170 })
  await personal.api.dispose()
  return { email, username: created.username as string, name: `Aluno Anamnese ${suffix}`, linkId: created.id as number }
}

test.describe('v0.1.1 — anamnese e Nutrição', () => {
  test('aluno preenche por etapas, recarrega e retoma do servidor, conclui e atualiza com histórico', async ({ page }) => {
    const student = await newStudent()
    await login(page, student.email, /\/my-workouts$/)

    // entrada discreta: Perfil › Nutrição e anamnese › Anamnese
    await page.goto('/my-profile')
    await page.getByRole('link', { name: 'Nutrição e anamnese' }).click()
    await expect(page).toHaveURL(/\/my-nutrition$/)
    await page.getByRole('link', { name: /Anamnese/ }).click()
    await expect(page.getByText('Não iniciada')).toBeVisible()
    await page.getByRole('link', { name: 'Começar' }).click()
    await expect(page).toHaveURL(/\/my-anamnesis\/edit$/)

    // Etapa A reaproveita a ficha (sem duplicar peso/altura)
    await expect(page.getByRole('heading', { name: 'Informações gerais' })).toBeVisible()
    await expect(page.locator('.ficha-mini')).toContainText('70 kg')
    await page.getByText('Passo a maior parte sentado').click()
    await page.getByRole('button', { name: 'Continuar', exact: true }).click()

    await expect(page.getByRole('heading', { name: 'Atividade física' })).toBeVisible()
    await page.getByText('Pouco ativo').click()
    await page.getByText('Caminhada').click()
    await expect(page.getByText('Rascunho salvo')).toBeVisible()

    // recarregar não perde nada: volta na mesma etapa com as respostas (vindas do backend)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Atividade física' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Pouco ativo' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Caminhada' })).toBeChecked()

    await page.getByRole('button', { name: 'Continuar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Saúde e limitações' })).toBeVisible()
    await page.getByRole('group', { name: 'Já teve alguma lesão relevante?' }).getByText('Sim', { exact: true }).click()
    await page.getByLabel(/Conte brevemente/).fill('Entorse no tornozelo')
    await page.getByRole('button', { name: 'Continuar', exact: true }).click()

    await expect(page.getByRole('heading', { name: 'Hábitos alimentares' })).toBeVisible()
    await page.getByRole('group', { name: /Quantas refeições/ }).getByText('4', { exact: true }).click()
    await page.getByRole('button', { name: 'Continuar', exact: true }).click()
    await page.getByLabel(/E com a alimentação/).fill('Comer com mais regularidade')
    await page.getByRole('button', { name: 'Revisar' }).click()

    await expect(page.getByRole('heading', { name: 'Revisar e concluir' })).toBeVisible()
    const conclude = page.getByRole('button', { name: 'Concluir anamnese' })
    await expect(conclude).toBeDisabled() // declaração obrigatória
    await page.getByText(/Entendo que estas respostas são informadas por mim/).click()
    await conclude.click()

    await expect(page).toHaveURL(/\/my-anamnesis$/)
    await expect(page.getByText('Anamnese concluída. Obrigado por compartilhar.')).toBeVisible()
    await expect(page.locator('.anamnesis-hero')).toContainText('Concluída')
    await expect(page.locator('.anamnesis-view')).toContainText('Entorse no tornozelo')
    await expect(page.getByText('Ninguém. Suas respostas são privadas até você liberar.')).toBeVisible()

    // atualizar gera nova versão; a anterior fica no histórico
    await page.getByRole('link', { name: 'Atualizar' }).click()
    await page.getByRole('button', { name: /Alimentação/ }).click()
    await page.getByRole('group', { name: /Quantas refeições/ }).getByText('5', { exact: true }).click()
    await page.getByRole('button', { name: /Revisão/ }).click()
    await page.getByText(/Entendo que estas respostas/).click()
    await page.getByRole('button', { name: 'Salvar atualização' }).click()
    await expect(page.locator('.anamnesis-hero')).toContainText('Atualizada')
    await expect(page.locator('.revision-list > li')).toHaveCount(2)
    await expect(page.locator('.revision-list > li').first()).toContainText('alterou Alimentação')

    // backend: duas revisões, ficha sem medidas novas
    const api = await apiLogin(student.email)
    expect(await call(api, 'get', '/me/anamnesis/revisions')).toHaveLength(2)
    expect(await call(api, 'get', '/me/measurements')).toHaveLength(1)
    await api.api.dispose()
  })

  test('nutricionista vincula por @, aluno aceita e libera só Alimentação; o nutricionista vê só isso', async ({ browser }) => {
    const student = await newStudent()
    const studentApi = await apiLogin(student.email)
    await call(studentApi, 'post', '/me/anamnesis')
    await call(studentApi, 'post', '/me/anamnesis/submit', {
      expectedVersion: 0, acknowledged: true,
      answers: { activity: { level: 'MODERATE' }, health: { pastInjuries: 'YES', pastInjuriesDetails: 'Lesao no joelho' }, nutrition: { mealsPerDay: 3, avoidedFoods: 'Frituras' } },
    })

    const nutriApi = await apiLogin(NUTRI)
    const saved = await call(nutriApi, 'put', '/nutrition/profile', { councilRegistration: 'CRN-3 12345', about: null })
    expect(saved.registrationVerified).toBe(false)
    await nutriApi.api.dispose()

    // nutricionista: área própria, sem as rotas do personal
    const nutri = await (await browser.newContext()).newPage()
    await login(nutri, NUTRI, /\/nutrition$/)
    await expect(nutri.getByRole('heading', { name: /Olá/ })).toBeVisible()
    await nutri.goto('/workouts')
    await expect(nutri).toHaveURL(/\/nutrition$/) // rota de personal não abre para nutricionista
    await nutri.getByRole('link', { name: 'Vincular aluno' }).first().click()
    await nutri.getByLabel('@username do aluno').fill(`@${student.username}`)
    await nutri.getByRole('button', { name: 'Enviar convite' }).click()
    await expect(nutri.getByText(`Convite enviado para @${student.username}.`)).toBeVisible()

    // aluno: convite aparece no Perfil; aceitar não libera nada
    const page = await (await browser.newContext()).newPage()
    await login(page, student.email, /\/my-workouts$/)
    await page.goto('/my-profile')
    const invite = page.locator('.request-card').filter({ hasText: 'Nutricionista' })
    await expect(invite).toContainText('autodeclarado')
    await invite.getByRole('button', { name: 'Aceitar' }).click()
    await expect(page.getByText(/agora acompanha você/)).toBeVisible()
    const card = page.locator('.link-card').filter({ hasText: 'Nutricionista ·' })
    await expect(card.getByRole('switch', { name: /Alimentação/ })).not.toBeChecked()
    await expect(card.getByRole('switch', { name: /Saúde e limitações/ })).not.toBeChecked()
    await card.getByRole('switch', { name: /Alimentação/ }).click()
    await expect(card.getByRole('switch', { name: /Alimentação/ })).toBeChecked()

    // nutricionista: vê Alimentação; Saúde e Atividade aparecem como não compartilhadas
    await nutri.goto('/nutrition/clients')
    await nutri.getByRole('link', { name: new RegExp(student.name) }).click()
    await expect(nutri.locator('.anamnesis-view')).toContainText('Frituras')
    await expect(nutri.locator('.anamnesis-part', { hasText: 'Saúde e limitações' })).toContainText('Não compartilhado com você.')
    await expect(nutri.locator('.anamnesis-view')).not.toContainText('Lesao no joelho')
    await nutri.getByRole('button', { name: 'Ficha' }).click()
    await expect(nutri.getByText('O aluno não liberou as medidas para você.')).toBeVisible()

    // aluno encerra o vínculo → nutricionista perde o acesso
    // v0.1.2: o vínculo de treino também tem "Encerrar vínculo"; este é o da nutricionista.
    await card.getByRole('button', { name: 'Encerrar vínculo' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Encerrar vínculo' }).click()
    await expect(page.getByText('Vínculo encerrado.')).toBeVisible()
    await nutri.reload()
    await expect(nutri.getByRole('alert')).toBeVisible()

    // o vínculo de treino do personal continua intacto
    expect(await call(studentApi, 'get', '/me/links')).toHaveLength(1)
    await studentApi.api.dispose()
  })
})
