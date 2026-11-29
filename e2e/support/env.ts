/**
 * v1.1.1 — um único lugar decide para qual API os E2E falam. SEMPRE a API isolada (8081, banco stepup_e2e),
 * nos dois alvos (preview e dev). Antes, o alvo "dev" usava a API 8080 = banco da demonstração, e cada rodada
 * deixava "Aluno E2E <carimbo>" na apresentação. Apontar para a 8080 agora é recusado.
 */
export const E2E_API_PORT = '8081'
const DEMO_API_PORT = '8080'

export function e2eApiUrl(raw = process.env.E2E_API_URL ?? `http://127.0.0.1:${E2E_API_PORT}`) {
  const url = new URL(raw)
  // v1.1.2: 3000 = frontend do Docker, que encaminha /api para a API da demonstração.
  if (url.port === DEMO_API_PORT || url.port === '3000') {
    throw new Error(`E2E recusado: ${raw} é a API da demonstração (banco stepup). Os E2E só rodam contra a API isolada (porta ${E2E_API_PORT}, banco stepup_e2e).`)
  }
  return raw.replace(/\/$/, '')
}

export const API_URL = e2eApiUrl()
