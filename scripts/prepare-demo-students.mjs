#!/usr/bin/env node
/**
 * Prepara a lista de alunos para DEMONSTRAÇÃO, só pela API existente (nada direto no banco).
 *
 * O que pode fazer (cada item exige sua própria flag; sem --apply tudo é SIMULAÇÃO):
 *  --create-demo           cria alunos com nomes naturais (e-mail @demo.stepup.dev). Idempotente: pula e-mails existentes.
 *  --rename-seed-student   renomeia o aluno do seed (aluno@stepup.dev) de "Aluno Demo" para "Ana Beatriz Martins".
 *                          Só se o nome atual for exatamente "Aluno Demo". E-mail, senha e id não mudam.
 *  --deactivate-test       desativa (DELETE /students/{id}, exclusão LÓGICA já existente) alunos de TESTE:
 *                          nome com carimbo de 13 dígitos (Date.now() dos E2E/roteiros) E e-mail @test.dev.
 *                          Login do aluno é bloqueado; treinos e conclusões continuam no banco.
 *  --archive-test-workouts arquiva (POST /workouts/{id}/archive, reversível) treinos ativos com carimbo de 13 dígitos no nome.
 *  --deactivate-test-exercises (v0.1.10) desativa (DELETE /exercises/{id}, exclusão LÓGICA já existente) exercícios
 *                          com carimbo de 13 dígitos no nome (criados por E2E/roteiros). Treinos antigos que os usam
 *                          não mudam: exercício desativado continua no treino e no histórico.
 *
 * Segurança: só API local (localhost/127.0.0.1) salvo --allow-remote; credenciais por variável de ambiente;
 * nunca altera alunos reais (o filtro de teste exige o carimbo E o domínio @test.dev); nada é apagado fisicamente.
 * Recusa a porta 8081 (API dos E2E, banco stepup_e2e): demonstração e testes não se misturam.
 * Ordem sugerida: primeiro sem --apply (simulação), conferir a lista, depois repetir com --apply.
 *
 * Uso (PowerShell):
 *   $env:STEPUP_SEED_EMAIL="personal@stepup.dev"; $env:STEPUP_SEED_PASSWORD="..."
 *   $env:STEPUP_DEMO_STUDENT_PASSWORD="..."      # senha inicial dos alunos de demonstração (mín. 8)
 *   npm run demo:students -- --api http://localhost:8080 --create-demo --rename-seed-student            # simulação
 *   npm run demo:students -- --api http://localhost:8080 --create-demo --rename-seed-student --apply    # grava
 */

const DEMO_STUDENTS = [
  'Lucas Oliveira', 'Mariana Costa', 'Rafael Almeida', 'Beatriz Fernandes',
  'Pedro Henrique Lima', 'Camila Rodrigues', 'Gabriel Souza', 'Juliana Pereira',
]
const SEED_STUDENT = { email: 'aluno@stepup.dev', from: 'Aluno Demo', to: 'Ana Beatriz Martins' }
const TEST_NAME = /\d{13}/
const TEST_EMAIL = /@test\.dev$/i

const args = process.argv.slice(2)
const flag = name => args.includes(name)
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }

const apiUrl = (option('--api') ?? process.env.STEPUP_API_URL ?? '').replace(/\/$/, '')
const apply = flag('--apply')
const actions = {
  createDemo: flag('--create-demo'),
  renameSeed: flag('--rename-seed-student'),
  deactivateTest: flag('--deactivate-test'),
  archiveTestWorkouts: flag('--archive-test-workouts'),
  deactivateTestExercises: flag('--deactivate-test-exercises'),
}

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

if (!apiUrl) fail('Informe a API: --api http://localhost:8080 (ou STEPUP_API_URL).')
let host
try { host = new URL(apiUrl).hostname } catch { fail(`URL inválida: ${apiUrl}`) }
if (!['localhost', '127.0.0.1', '::1'].includes(host) && !flag('--allow-remote')) {
  fail(`Recusado: ${host} não é local. Para outro ambiente, confirme conscientemente com --allow-remote.`)
}
if (new URL(apiUrl).port === '8081') fail('Recusado: a porta 8081 é a API dos testes E2E (banco stepup_e2e), não a da demonstração.')
if (!Object.values(actions).some(Boolean)) fail('Nada a fazer: use --create-demo, --rename-seed-student, --deactivate-test, --archive-test-workouts e/ou --deactivate-test-exercises.')
const email = process.env.STEPUP_SEED_EMAIL
const password = process.env.STEPUP_SEED_PASSWORD
if (!email || !password) fail('Defina STEPUP_SEED_EMAIL e STEPUP_SEED_PASSWORD (conta PERSONAL).')
const demoPassword = process.env.STEPUP_DEMO_STUDENT_PASSWORD
if (actions.createDemo && (!demoPassword || demoPassword.length < 8)) fail('Defina STEPUP_DEMO_STUDENT_PASSWORD (mín. 8 caracteres) para criar alunos de demonstração.')

const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().split(/\s+/)
const demoEmail = name => { const parts = slug(name); return `${parts[0]}.${parts[parts.length - 1]}@demo.stepup.dev` }

async function request(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${payload?.message ?? ''}`.trim())
  return payload
}

console.log(`StepUp · preparação de alunos para demonstração (${apply ? 'GRAVANDO' : 'simulação, use --apply para gravar'})`)
console.log(`API: ${apiUrl}\n`)

const session = await request('/auth/login', { method: 'POST', body: { email, password } })
if (session?.user?.role !== 'PERSONAL') fail('A conta informada precisa ser PERSONAL.')
const token = session.token
const students = await request('/students', { token })
const byEmail = new Map(students.map(student => [student.email.toLowerCase(), student]))
const summary = []

if (actions.createDemo) {
  let created = 0
  for (const name of DEMO_STUDENTS) {
    const address = demoEmail(name)
    if (byEmail.has(address)) { console.log(`  = já existe     ${name} <${address}>`); continue }
    if (apply) await request('/students', { method: 'POST', token, body: { name, email: address, password: demoPassword } })
    created++
    console.log(`  + ${apply ? 'criado       ' : 'a criar      '} ${name} <${address}>`)
  }
  summary.push(`${created} aluno(s) de demonstração ${apply ? 'criado(s)' : 'a criar'}`)
}

if (actions.renameSeed) {
  const seed = byEmail.get(SEED_STUDENT.email)
  if (!seed) console.log(`  · ${SEED_STUDENT.email} não está na lista deste personal; nada a renomear.`)
  else if (seed.name !== SEED_STUDENT.from) console.log(`  = seed já se chama "${seed.name}"; nada a renomear.`)
  else {
    // PUT exige name + email; sem password a senha atual é mantida.
    if (apply) await request(`/students/${seed.id}`, { method: 'PUT', token, body: { name: SEED_STUDENT.to, email: seed.email } })
    console.log(`  ~ ${apply ? 'renomeado    ' : 'a renomear   '} "${seed.name}" → "${SEED_STUDENT.to}" (id ${seed.id}, e-mail e senha mantidos)`)
    summary.push(`aluno do seed ${apply ? 'renomeado' : 'a renomear'}`)
  }
}

if (actions.deactivateTest) {
  const targets = students.filter(student => TEST_NAME.test(student.name) && TEST_EMAIL.test(student.email))
  for (const student of targets) {
    if (apply) await request(`/students/${student.id}`, { method: 'DELETE', token })
    console.log(`  - ${apply ? 'desativado   ' : 'a desativar  '} ${student.name} <${student.email}>`)
  }
  summary.push(`${targets.length} aluno(s) de teste ${apply ? 'desativado(s)' : 'a desativar'} (histórico preservado)`)
}

if (actions.archiveTestWorkouts) {
  const workouts = await request('/workouts', { token })
  const targets = workouts.filter(workout => TEST_NAME.test(workout.name))
  for (const workout of targets) {
    if (apply) await request(`/workouts/${workout.id}/archive`, { method: 'POST', token })
    console.log(`  ▫ ${apply ? 'arquivado    ' : 'a arquivar   '} ${workout.name} (${workout.studentName})`)
  }
  summary.push(`${targets.length} treino(s) de teste ${apply ? 'arquivado(s)' : 'a arquivar'} (reversível em Treinos › Arquivados)`)
}

if (actions.deactivateTestExercises) {
  const exercises = await request('/exercises', { token })
  const targets = exercises.filter(exercise => TEST_NAME.test(exercise.name))
  for (const exercise of targets) {
    if (apply) await request(`/exercises/${exercise.id}`, { method: 'DELETE', token })
    console.log(`  - ${apply ? 'desativado   ' : 'a desativar  '} exercício ${exercise.name}`)
  }
  summary.push(`${targets.length} exercício(s) de teste ${apply ? 'desativado(s)' : 'a desativar'} (treinos antigos não mudam)`)
}

console.log(`\nResumo: ${summary.join('; ')}.`)
