import { APIRequestContext, expect, Page, request as playwrightRequest, test } from '@playwright/test'
import { API_URL } from './support/env'

/**
 * v1.1.1 — menu da conta, "Meu perfil" do aluno e do personal, e registrar ≠ corrigir medidas.
 * Banco E2E isolado (API 8081); preparação pela API com sufixo único.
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

async function call(ctx: Ctx, method: 'get' | 'post' | 'put', path: string, data?: unknown) {
  const response = await ctx.api[method](path, { data, headers: ctx.headers })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy()
  return response.json()
}

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('textbox', { name: 'Senha' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/(dashboard|my-workouts)$/)
}

/** Abre o menu da conta visível (barra lateral no desktop, cabeçalho no celular) e escolhe a opção. */
async function accountMenu(page: Page, option: 'Meu perfil' | 'Configurações' | 'Sair') {
  const menu = page.locator('details.user-menu').filter({ visible: true }).first()
  await menu.locator('summary').click()
  const item = option === 'Sair' ? menu.getByRole('button', { name: option }) : menu.getByRole('link', { name: option })
  await item.click()
}

async function register(page: Page, values: { weight?: string; height?: string }) {
  await page.getByRole('button', { name: 'Registrar medida' }).click()
  const dialog = page.getByRole('dialog', { name: 'Registrar medida' })
  if (values.weight) await dialog.getByLabel('Peso (kg)').fill(values.weight)
  if (values.height) await dialog.getByLabel('Altura (cm)').fill(values.height)
  await dialog.getByRole('button', { name: 'Registrar medida' }).click()
}

test.describe('v1.1.1 — perfis e correção de medidas', () => {
  test('aluno: altura digitada errada é corrigida no mesmo dia, sem virar evolução, com auditoria; descarte tira do valor atual', async ({ page }) => {
    const suffix = unique()
    const personal = await apiLogin(PERSONAL)
    const email = `aluno-perfil-${suffix}@test.dev`
    await call(personal, 'post', '/students', { name: `Aluno Perfil ${suffix}`, email, password: PASSWORD })
    await personal.api.dispose()

    await login(page, email)
    await accountMenu(page, 'Meu perfil')
    await expect(page).toHaveURL(/\/my-profile$/)
    await expect(page.getByRole('heading', { name: 'Minha ficha' })).toBeVisible()
    // Formulários não ficam abertos na página.
    await expect(page.getByLabel('Altura (cm)')).toHaveCount(0)

    await register(page, { height: '172' })
    await expect(page.getByText('Medida registrada.')).toBeVisible()

    // 5 minutos depois: percebe o erro e informa 174. O app detecta o registro do dia e oferece corrigir.
    await register(page, { height: '174' })
    const sameDay = page.getByRole('dialog', { name: 'Já existe medida neste dia' })
    await expect(sameDay).toContainText('172 cm')
    await sameDay.getByRole('button', { name: 'Corrigir este registro' }).click()
    const correction = page.getByRole('dialog', { name: 'Corrigir medida' })
    await expect(correction.getByLabel('Altura (cm)')).toHaveValue('174')
    await correction.getByRole('button', { name: 'Salvar correção' }).click()
    await expect(page.getByText('Medida corrigida.')).toBeVisible()

    const items = page.locator('.measure-list > li')
    await expect(items).toHaveCount(1)
    await expect(items.first()).toContainText('174 cm')
    await expect(items.first()).toContainText('Corrigida')
    await expect(items.first()).not.toContainText('vs. anterior') // nenhuma "evolução" de +2 cm
    await items.first().getByText(/Histórico de alterações/).click()
    await expect(items.first()).toContainText('172 cm → 174 cm')
    await expect(page.locator('.ficha-summary')).toContainText('174 cm')

    // Backend é a fonte de verdade: uma única observação, valor atual e evolução com 174.
    const student = await apiLogin(email)
    const list = await call(student, 'get', '/me/measurements')
    expect(list).toHaveLength(1)
    expect(list[0].revisions[0]).toMatchObject({ action: 'CORRECTED', previousHeightCm: 172, newHeightCm: 174 })
    expect((await call(student, 'get', '/me/evolution?range=all')).measurements.currentHeightCm).toBe(174)

    // Peso registrado por engano: descartar mantém no histórico, mas tira do valor atual.
    await register(page, { weight: '96' })
    await expect(page.getByText('Medida registrada.')).toBeVisible()
    const weightItem = items.filter({ hasText: '96 kg' })
    await weightItem.locator('summary[aria-label^="Ações da medida"]').click()
    await weightItem.getByRole('button', { name: 'Descartar' }).click()
    await page.getByRole('dialog', { name: 'Descartar esta medida?' }).getByRole('button', { name: 'Descartar' }).click()
    await expect(page.getByText('Medida descartada.')).toBeVisible()
    await expect(weightItem).toContainText('Descartada')
    await expect(page.locator('.ficha-summary > div').filter({ hasText: 'Peso atual' }).locator('dd')).toHaveText('—')
    expect((await call(student, 'get', '/me/profile')).current.weightKg).toBeNull()
    await student.api.dispose()
  })

  test('aluno edita os próprios dados; o personal vê o nome novo e a ficha pelo Perfil do Aluno, não pelo Meu perfil', async ({ browser }) => {
    const suffix = unique()
    const personalApi = await apiLogin(PERSONAL)
    const email = `aluno-dados-${suffix}@test.dev`
    const created = await call(personalApi, 'post', '/students', { name: `Aluno Dados ${suffix}`, email, password: PASSWORD })
    await personalApi.api.dispose()

    const student = await (await browser.newContext()).newPage()
    await login(student, email)
    await student.goto('/my-profile?tab=personal')
    await expect(student.locator('.account-details')).toContainText(email)
    await student.getByRole('button', { name: 'Editar', exact: true }).click()
    const dialog = student.getByRole('dialog', { name: 'Editar informações pessoais' })
    await dialog.getByLabel('Nome').fill(`Aluna Renomeada ${suffix}`)
    await dialog.getByLabel('Objetivo').selectOption({ label: 'Mobilidade' })
    await dialog.getByLabel('Username').fill('admin') // reservado: recusado com a regra visível
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(dialog).toContainText(/Username indisponível ou reservado|Use 3 a 30/)
    await dialog.getByLabel('Username').fill(`renomeada.${suffix}`)
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(student.getByText('Dados atualizados.')).toBeVisible()
    await expect(student.locator('.profile-hero h1')).toHaveText(`Aluna Renomeada ${suffix}`)
    await expect(student.locator('.ficha-summary')).toContainText('Mobilidade')
    // o menu da conta acompanha o nome novo
    await expect(student.locator('details.user-menu summary').filter({ visible: true }).first()).toHaveAttribute('aria-label', new RegExp(`Aluna Renomeada ${suffix}`))

    const personal = await (await browser.newContext()).newPage()
    await login(personal, PERSONAL)
    await personal.goto(`/students/${created.id}?tab=ficha`)
    await expect(personal.locator('.profile-hero h1')).toHaveText(`Aluna Renomeada ${suffix}`)
    await expect(personal.locator('.ficha-summary')).toContainText('Mobilidade')
    // "Meu perfil" do personal é outra rota e mostra a conta DELE
    await accountMenu(personal, 'Meu perfil')
    await expect(personal).toHaveURL(/\/profile$/)
    await expect(personal.locator('.profile-hero h1')).toHaveText('Personal Demo')

    for (const page of [student, personal]) await page.context().close()
  })

  test('personal: Meu perfil com resumo real e edição do nome; Configurações sem dados físicos; menu no celular', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await login(page, OTHER_PERSONAL)
    const api = await apiLogin(OTHER_PERSONAL)
    const account = await call(api, 'get', '/account')

    await accountMenu(page, 'Meu perfil') // cabeçalho (celular)
    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.locator('.account-summary')).toContainText(`Alunos vinculados${account.summary.activeStudents}`)
    await expect(page.locator('.account-summary')).toContainText(`Treinos ativos${account.summary.activeWorkouts}`)

    const original = account.name
    const renamed = `${original} ${unique()}`
    try {
      await page.getByRole('button', { name: 'Editar perfil' }).click()
      const dialog = page.getByRole('dialog', { name: 'Editar perfil' })
      // folha inferior sem estouro horizontal
      const box = await dialog.boundingBox()
      expect(box && box.x >= 0 && box.x + box.width <= 390).toBeTruthy()
      await dialog.getByLabel('Nome').fill(renamed)
      await dialog.getByRole('button', { name: 'Salvar' }).click()
      await expect(page.getByText('Perfil atualizado.')).toBeVisible()
      await expect(page.locator('.profile-hero h1')).toHaveText(renamed)
      expect((await call(api, 'get', '/account')).name).toBe(renamed)
    } finally {
      await call(api, 'put', '/account', { name: original, username: account.username })
    }

    await accountMenu(page, 'Configurações')
    await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible()
    await expect(page.locator('legend', { hasText: 'Tema' })).toBeVisible()
    await expect(page.getByText(/Peso|Altura|Medidas/)).toHaveCount(0)

    await accountMenu(page, 'Sair')
    await expect(page).toHaveURL(/\/login$/)
    await api.api.dispose()
    await context.close()
  })
})
