import { expect, Page, test } from '@playwright/test'

/**
 * v1.1.2 — cadastro público pela interface. Banco E2E isolado (API 8081, stepup_e2e): as contas criadas aqui
 * nunca chegam ao banco da demonstração.
 */
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`

async function fillSignup(page: Page, data: { type: 'Sou aluno' | 'Sou personal trainer'; name: string; email: string; username?: string; password: string; confirm?: string }) {
  await page.goto('/login')
  await page.getByRole('link', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/\/signup$/)
  await page.getByText(data.type).click()
  await page.getByLabel('Nome').fill(data.name)
  await page.getByLabel('E-mail').fill(data.email)
  if (data.username) await page.getByLabel('Username').fill(data.username)
  await page.getByLabel('Senha', { exact: true }).fill(data.password)
  await page.getByLabel('Confirmar senha').fill(data.confirm ?? data.password)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}

test.describe('v1.1.2 — criar conta', () => {
  test('aluno cria conta, entra no próprio perfil, sai e entra de novo pelo login', async ({ page }) => {
    const suffix = unique()
    const email = `cadastro-aluno-${suffix}@test.dev`
    await fillSignup(page, { type: 'Sou aluno', name: `Clara Cadastro ${suffix}`, email, password: 'senhaForte1' })

    await expect(page).toHaveURL(/\/my-profile$/)
    await expect(page.getByText(/Conta criada\. Seu @ é clara\./)).toBeVisible()
    await expect(page.locator('.profile-hero h1')).toHaveText(`Clara Cadastro ${suffix}`)
    // refresh mantém a sessão e a rota
    await page.reload()
    await expect(page.locator('.profile-hero h1')).toHaveText(`Clara Cadastro ${suffix}`)

    // sair e entrar pelo fluxo de login existente
    await page.locator('details.user-menu').filter({ visible: true }).first().locator('summary').click()
    await page.getByRole('button', { name: 'Sair' }).filter({ visible: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.getByLabel('E-mail').fill(email)
    await page.getByRole('textbox', { name: 'Senha' }).fill('senhaForte1')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/my-workouts$/)
    // aluno não abre área de personal
    await page.goto('/students')
    await expect(page).toHaveURL(/\/my-workouts$/)
  })

  test('personal cria conta e cai no dashboard com os primeiros passos', async ({ page }) => {
    const suffix = unique()
    await fillSignup(page, { type: 'Sou personal trainer', name: `Paulo Personal ${suffix}`, email: `cadastro-personal-${suffix}@test.dev`, username: `paulo.p${suffix}`.slice(0, 30), password: 'treino2026x' })
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByText(/Conta criada\. Comece cadastrando um aluno/)).toBeVisible()
    await expect(page.getByLabel('Primeiros passos')).toBeVisible()
    await page.goto('/students')
    await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible()
  })

  test('validações e conflitos aparecem no campo certo, sem criar conta', async ({ page }) => {
    // senhas diferentes e sem tipo de conta: validação local, nada é enviado
    await page.goto('/signup')
    await page.getByLabel('Nome').fill('Teste Validação')
    await page.getByLabel('E-mail').fill('invalido')
    await page.getByLabel('Senha', { exact: true }).fill('curta')
    await page.getByLabel('Confirmar senha').fill('outra')
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await expect(page.getByText('Escolha o tipo de conta.')).toBeVisible()
    await expect(page.getByText('Digite um e-mail válido.')).toBeVisible()
    await expect(page.getByText('A senha deve ter entre 8 e 72 caracteres.')).toBeVisible()
    await expect(page.getByText('As senhas não coincidem.')).toBeVisible()
    await expect(page).toHaveURL(/\/signup$/)

    // e-mail já usado (conta do seed do banco E2E): 409 do backend, mostrado no campo
    await fillSignup(page, { type: 'Sou aluno', name: 'Outra Pessoa', email: 'personal@stepup.dev', username: `outra.${unique()}`.slice(0, 30), password: 'senhaForte1' })
    await expect(page.locator('#signup-email-error')).toHaveText('Já existe uma conta com este e-mail.')
    await expect(page).toHaveURL(/\/signup$/)
  })
})
