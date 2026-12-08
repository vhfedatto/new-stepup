import { expect, Page } from '@playwright/test'

/**
 * v1.2.x — atalhos para o Workout Player (/my-workouts/:id/play) nos E2E. A execução saiu da página de detalhe:
 * "Iniciar treino" (detalhe) cria a sessão e abre o player; cada série é confirmada no player.
 */
export const playerTitle = (page: Page) => page.locator('#player-exercise-name')

/** Detalhe do treino → "Iniciar treino" → player aberto no 1º exercício. */
export async function startFromDetail(page: Page) {
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page).toHaveURL(/\/my-workouts\/\d+\/play$/)
  await expect(playerTitle(page)).toBeVisible()
}

/**
 * Registra as séries do exercício em exibição sem cronômetro. `reps[i]` ajusta a série i+1 (ausente = prescrito).
 * A última série planejada usa "Salvar e concluir exercício"; o descanso automático entre séries é pulado.
 */
export async function logExercise(page: Page, sets: number, reps: Array<number | undefined> = []) {
  for (let set = 1; set <= sets; set++) {
    await page.getByRole('button', { name: 'Registrar sem cronômetro' }).click()
    if (reps[set - 1] !== undefined) await page.getByLabel('Repetições').fill(String(reps[set - 1]))
    const last = set === sets
    await page.getByRole('button', { name: last ? 'Salvar e concluir exercício' : `Salvar série ${set}` }).click()
    if (last) break
    const skipRest = page.getByRole('button', { name: 'Pular descanso' })
    const nextLog = page.getByRole('button', { name: 'Registrar sem cronômetro' })
    await expect(skipRest.or(nextLog)).toBeVisible()
    if (await skipRest.isVisible()) await skipRest.click()
  }
}

/** Finaliza pelo painel do player e espera a tela de conclusão. */
export async function finishInPlayer(page: Page) {
  await page.locator('.player-dock').getByRole('button', { name: 'Finalizar treino' }).click()
  await expect(page.getByRole('heading', { name: 'Treino concluído' })).toBeVisible()
}
