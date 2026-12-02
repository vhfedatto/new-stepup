/**
 * Dados FICTÍCIOS da demonstração (usados por scripts/demo-data.mjs seed). Nenhum dado real.
 *
 * Datas são relativas ao dia em que o seed roda ("há N dias"). Exercícios são referenciados pelo NOME do
 * catálogo (src/data/exercise-catalog.json), para que o front resolva equipamento, ilustração e passos.
 * Objetivos usam somente os valores aceitos pelo schema (ck_student_profiles_goal); "emagrecimento" não é um
 * objetivo do sistema, então aparece apenas no texto livre da anamnese, com o objetivo CONDITIONING/ENDURANCE.
 */

/** Dias "há N dias", de `from` até `to`, a cada `step`; `skip` remove faltas. */
const every = (from, step, to, skip = []) => {
  const days = []
  for (let d = from; d >= to; d -= step) if (!skip.includes(d)) days.push(d)
  return days
}

const DEMO = '@demo.stepup.dev'

/** Alunos do Personal Demo. `perms` = o que o aluno concedeu ao personal (ficha e escopos da anamnese). */
export const STUDENTS = [
  { email: 'aluno@stepup.dev', name: 'Ana Beatriz Martins', birth: '1996-04-12', goal: 'HYPERTROPHY',
    notes: 'Treina à noite, 3x por semana. Foco em membros inferiores.' },
  { email: `gabriel.monteiro${DEMO}`, username: 'gabriel.monteiro', name: 'Gabriel Monteiro', birth: '1998-05-14', goal: 'HYPERTROPHY',
    notes: 'Divisão ABCD, 4x por semana. Muito assíduo.', perms: { activity: true, health: true } },
  { email: `lucas.almeida${DEMO}`, username: 'lucas.almeida', name: 'Lucas Almeida', birth: '1991-09-03', goal: 'STRENGTH',
    notes: 'Experiência avançada. Progressão de carga nos básicos.', perms: { activity: true, health: true, nutrition: true } },
  { email: `rafael.martins${DEMO}`, username: 'rafael.martins', name: 'Rafael Martins', birth: '1987-06-15', goal: 'CONDITIONING',
    notes: 'Objetivo de emagrecimento. Trabalho sentado o dia todo.', perms: { activity: true } },
  { email: `pedro.carvalho${DEMO}`, username: 'pedro.carvalho', name: 'Pedro Henrique Carvalho', birth: '2000-02-08', goal: 'STRENGTH',
    notes: 'Retornando aos treinos após o período de provas.' },
  { email: `matheus.ribeiro${DEMO}`, username: 'matheus.ribeiro', name: 'Matheus Ribeiro', birth: '1995-10-19', goal: 'ENDURANCE',
    notes: 'Corre aos fins de semana; preparação para prova de 10 km.' },
  { email: `mariana.costa${DEMO}`, username: 'mariana.costa', name: 'Mariana Costa', birth: '1999-01-27', goal: 'HYPERTROPHY',
    notes: 'Foco em glúteos e posteriores.', perms: { activity: true, health: true, nutrition: true } },
  { email: `beatriz.fernandes${DEMO}`, username: 'beatriz.fernandes', name: 'Beatriz Fernandes', birth: '1990-07-30', goal: 'WELLBEING',
    notes: 'Busca qualidade de vida e alívio de dores nas costas.', perms: { activity: true, nutrition: true } },
  { email: `isabela.oliveira${DEMO}`, username: 'isabela.oliveira', name: 'Isabela Oliveira', birth: '1997-03-11', goal: 'CONDITIONING',
    notes: 'Emagrecimento com treinos funcionais.', perms: { activity: true, health: true, nutrition: true } },
  { email: `camila.rodrigues${DEMO}`, username: 'camila.rodrigues', name: 'Camila Rodrigues', birth: '1994-11-08', goal: 'MOBILITY',
    notes: 'Aluna nova. Ainda não liberou a ficha de medidas.', measurements: false },
  { email: `analuisa.mendes${DEMO}`, username: 'analuisa.mendes', name: 'Ana Luísa Mendes', birth: '1985-12-22', goal: 'WELLBEING',
    notes: 'Vinculou-se pelo convite do personal. Fortalecimento geral.', linked: true, editMeasurements: false,
    perms: { activity: true, health: true } },
]

/** Treinos: [exercício do catálogo, séries, repetições, descanso em segundos], na ordem de execução. */
export const PLANS = {
  'Treino A — Peito e Tríceps': [['Supino reto com barra', 4, 10, 90], ['Supino inclinado com halteres', 3, 10, 90], ['Crucifixo com halteres', 3, 12, 60], ['Crossover na polia', 3, 12, 60], ['Tríceps na polia', 3, 12, 60], ['Tríceps francês', 3, 10, 60]],
  'Treino B — Costas e Bíceps': [['Puxada alta', 4, 10, 90], ['Remada curvada', 4, 8, 90], ['Remada unilateral com halter', 3, 10, 60], ['Face pull', 3, 15, 45], ['Rosca direta', 3, 10, 60], ['Rosca martelo', 3, 12, 45]],
  'Treino C — Pernas': [['Agachamento livre', 4, 8, 120], ['Leg press 45°', 4, 12, 90], ['Cadeira extensora', 3, 12, 60], ['Mesa flexora', 3, 12, 60], ['Stiff', 3, 10, 90], ['Elevação de panturrilhas', 4, 15, 45]],
  'Treino D — Ombros e Abdômen': [['Desenvolvimento militar', 4, 8, 90], ['Elevação lateral', 3, 12, 45], ['Elevação frontal', 3, 12, 45], ['Crucifixo inverso', 3, 12, 45], ['Abdominal infra', 3, 15, 30], ['Russian twist', 3, 20, 30]],
  'Full Body — Iniciante': [['Leg press 45°', 3, 12, 90], ['Supino na máquina', 3, 12, 60], ['Puxada alta', 3, 12, 60], ['Desenvolvimento com halteres', 3, 12, 60], ['Elevação pélvica', 3, 12, 60], ['Abdominal tradicional', 3, 15, 30]],
  'Upper Body': [['Supino reto com barra', 4, 8, 120], ['Barra fixa', 4, 6, 120], ['Desenvolvimento Arnold', 3, 10, 90], ['Remada cavalinho', 3, 10, 90], ['Rosca Scott', 3, 10, 60], ['Tríceps testa', 3, 10, 60]],
  'Lower Body': [['Agachamento búlgaro', 3, 10, 90], ['Leg press 45°', 4, 10, 90], ['Flexão nórdica', 3, 6, 120], ['Cadeira abdutora', 3, 15, 45], ['Panturrilha sentada', 4, 15, 45]],
  'Condicionamento Funcional': [['Polichinelo', 4, 30, 30], ['Burpee', 4, 10, 45], ['Subida no step', 3, 20, 45], ['Flexão de braços', 3, 12, 45], ['Abdominal bicicleta', 3, 20, 30], ['Russian twist', 3, 20, 30]],
  'Hipertrofia — Membros Inferiores': [['Agachamento livre', 5, 8, 120], ['Agachamento sumô', 4, 10, 90], ['Elevação pélvica', 4, 10, 90], ['Cadeira extensora', 4, 12, 60], ['Mesa flexora', 4, 12, 60], ['Glúteo na polia', 3, 12, 45], ['Cadeira adutora', 3, 15, 45]],
  'Fortalecimento Muscular': [['Leg press 45°', 3, 12, 60], ['Supino na máquina', 3, 12, 60], ['Remada baixa', 3, 12, 60], ['Elevação lateral', 3, 12, 45], ['Mergulho em banco', 3, 10, 45], ['Dead bug', 3, 10, 30]],
}

const a = 'aluno@stepup.dev'
const s = user => `${user}${DEMO}`

/**
 * Treinos por aluno. created = criado há N dias; done = conclusões há N dias; detailed = registro por exercício
 * (execução guiada); inProgress = execução PARCIAL em andamento (N primeiros exercícios feitos); archived = inativo.
 */
export const WORKOUTS = [
  { student: a, name: 'Hipertrofia — Membros Inferiores', created: 56, done: every(55, 7, 6), detailed: true },
  { student: a, name: 'Upper Body', created: 56, done: every(53, 7, 4, [32]), detailed: true },
  { student: a, name: 'Condicionamento Funcional', created: 58, archived: true, done: [57, 50, 45] },

  { student: s('gabriel.monteiro'), name: 'Treino A — Peito e Tríceps', created: 56, done: every(54, 7, 5), detailed: true },
  { student: s('gabriel.monteiro'), name: 'Treino B — Costas e Bíceps', created: 56, done: every(53, 7, 4), detailed: true },
  { student: s('gabriel.monteiro'), name: 'Treino C — Pernas', created: 56, done: every(51, 7, 2, [30]), detailed: true },
  { student: s('gabriel.monteiro'), name: 'Treino D — Ombros e Abdômen', created: 56, done: every(50, 7, 8), detailed: true, inProgress: 3 },

  { student: s('lucas.almeida'), name: 'Upper Body', created: 42, done: every(41, 7, 6), detailed: true },
  { student: s('lucas.almeida'), name: 'Lower Body', created: 42, done: every(39, 7, 4), detailed: true },
  { student: s('lucas.almeida'), name: 'Full Body — Iniciante', created: 60, archived: true, done: [56, 52, 48, 45] },

  { student: s('rafael.martins'), name: 'Condicionamento Funcional', created: 49, done: every(48, 4, 2, [32, 20]), detailed: true },
  { student: s('rafael.martins'), name: 'Full Body — Iniciante', created: 49, done: every(46, 7, 4) },

  { student: s('pedro.carvalho'), name: 'Full Body — Iniciante', created: 55, archived: true, done: [50, 46, 42, 37, 33] },
  { student: s('pedro.carvalho'), name: 'Fortalecimento Muscular', created: 3, done: [] },

  { student: s('matheus.ribeiro'), name: 'Condicionamento Funcional', created: 35, done: every(34, 5, 4), detailed: true },
  { student: s('matheus.ribeiro'), name: 'Lower Body', created: 35, done: every(33, 7, 5), detailed: true, inProgress: 2 },

  { student: s('mariana.costa'), name: 'Hipertrofia — Membros Inferiores', created: 42, done: [...every(40, 7, 5), ...every(37, 7, 2)].sort((x, y) => y - x), detailed: true },
  { student: s('mariana.costa'), name: 'Upper Body', created: 5, done: [] },

  { student: s('beatriz.fernandes'), name: 'Fortalecimento Muscular', created: 31, done: every(30, 7, 2), detailed: true },
  { student: s('beatriz.fernandes'), name: 'Condicionamento Funcional', created: 56, archived: true, done: [54, 47, 42] },

  { student: s('isabela.oliveira'), name: 'Condicionamento Funcional', created: 43, done: every(42, 4, 2, [26]), detailed: true },
  { student: s('isabela.oliveira'), name: 'Lower Body', created: 43, done: every(40, 7, 5), detailed: true },

  { student: s('camila.rodrigues'), name: 'Full Body — Iniciante', created: 2, done: [] },

  { student: s('analuisa.mendes'), name: 'Fortalecimento Muscular', created: 28, done: [...every(27, 7, 6), ...every(25, 7, 4)].sort((x, y) => y - x), detailed: true },
]

/**
 * Medidas: peso de `from` a `to` kg ao longo de `days` (há N dias); altura só na primeira. `by` = quem registrou.
 * Oscilação pequena e determinística para os gráficos não ficarem retos.
 */
const series = (from, to, height, days, by = 'PERSONAL') => days.map((d, i) => {
  const t = days.length === 1 ? 1 : i / (days.length - 1)
  const wobble = i === 0 || i === days.length - 1 ? 0 : [0.3, -0.2, 0.1, -0.3, 0.2][i % 5]
  return { daysAgo: d, weight: Math.round((from + (to - from) * t + wobble) * 10) / 10, height: i === 0 ? height : null,
    source: typeof by === 'function' ? by(i) : by }
})
const alt = i => (i % 2 ? 'STUDENT' : 'PERSONAL')

export const MEASUREMENTS = [
  [a, series(64.8, 63.2, 165.0, [56, 42, 28, 14, 2], alt)],
  [s('gabriel.monteiro'), series(74.0, 76.4, 178.0, [56, 49, 42, 35, 28, 21, 14, 7, 1])],
  [s('lucas.almeida'), series(86.5, 87.3, 182.0, [42, 28, 14, 3])],
  [s('rafael.martins'), series(94.2, 89.6, 176.0, [49, 42, 35, 28, 21, 14, 7, 1], alt)],
  [s('pedro.carvalho'), series(72.0, 72.6, 175.0, [50, 30, 3])],
  [s('matheus.ribeiro'), series(79.1, 77.4, 180.0, [35, 21, 7], 'STUDENT')],
  [s('mariana.costa'), series(58.2, 59.6, 162.0, [42, 28, 14, 2])],
  [s('beatriz.fernandes'), series(70.4, 68.5, 168.0, [31, 17, 3])],
  [s('isabela.oliveira'), series(66.8, 63.7, 164.0, [43, 36, 29, 22, 15, 8, 1], alt)],
  [s('camila.rodrigues'), series(61.0, 61.0, 170.0, [2], 'STUDENT')],
  [s('analuisa.mendes'), series(72.3, 70.6, 160.0, [28, 14, 4], 'STUDENT')],
]

// ------------------------------------------------------------------------------------------- anamnese (esquema v1)

/** Respostas no formato de AnamnesisAnswers (v1), já normalizadas: sem nulos, detalhe só com YES. */
const answers = ({ routine, level, freq, exp, practices, days, periods, health = {}, meals, usual, water, prefs, avoid,
  restrictions, restrictionsDetails, difficulties, trainingGoals, nutritionGoals, challenges, expectations }) => {
  const h = { limitations: 'NO', pastInjuries: 'NO', professionalRestrictions: 'NO', exerciseDiscomfort: 'NO', ...health }
  return {
    general: { dailyRoutine: routine },
    activity: { level, weeklyFrequency: freq, experience: exp, practices, availableDays: days, preferredPeriods: periods },
    health: h,
    nutrition: { mealsPerDay: meals, usualMeals: usual, waterIntake: water,
      ...(prefs && { preferences: prefs }), ...(avoid && { avoidedFoods: avoid }),
      ...(restrictions && { restrictions }), ...(restrictionsDetails && { restrictionsDetails }), ...(difficulties && { difficulties }) },
    goals: { trainingGoals, ...(nutritionGoals && { nutritionGoals }), ...(challenges && { challenges }), ...(expectations && { expectations }) },
  }
}

const FULL = ['BREAKFAST', 'LUNCH', 'AFTERNOON_SNACK', 'DINNER']

/**
 * status: COMPLETED (1 revisão), UPDATED (2 revisões) ou IN_PROGRESS (só rascunho). submitted = há N dias.
 * Nenhum dado é interpretado pelo sistema (sem diagnóstico, cálculo ou prescrição).
 */
export const ANAMNESES = [
  { student: a, status: 'COMPLETED', revisions: [[50, answers({ routine: 'MIXED', level: 'MODERATE', freq: 'THREE_FOUR', exp: 'INTERMEDIATE',
    practices: ['WEIGHT_TRAINING', 'WALKING'], days: 3, periods: ['EVENING'], meals: 4, usual: FULL, water: 'FROM_1_TO_2L',
    prefs: 'Gosto de frango, ovos e frutas.', difficulties: 'Janto tarde nos dias de treino.',
    trainingGoals: 'Ganhar massa muscular nos membros inferiores.', expectations: 'Ver evolução nas medidas em 3 meses.' })]] },
  { student: s('gabriel.monteiro'), status: 'COMPLETED', revisions: [[54, answers({ routine: 'MOSTLY_SITTING', level: 'HIGH', freq: 'THREE_FOUR', exp: 'INTERMEDIATE',
    practices: ['WEIGHT_TRAINING', 'TEAM_SPORTS'], days: 4, periods: ['MORNING'], meals: 5, usual: ['BREAKFAST', 'MORNING_SNACK', 'LUNCH', 'AFTERNOON_SNACK', 'DINNER'],
    water: 'MORE_THAN_2L', health: { pastInjuries: 'YES', pastInjuriesDetails: 'Entorse no tornozelo direito jogando futebol (2023), sem dor atual.' },
    trainingGoals: 'Hipertrofia, principalmente peitoral e ombros.', nutritionGoals: 'Aumentar a ingestão de proteínas.' })]] },
  { student: s('lucas.almeida'), status: 'COMPLETED', revisions: [[41, answers({ routine: 'MIXED', level: 'HIGH', freq: 'FIVE_PLUS', exp: 'ADVANCED',
    practices: ['WEIGHT_TRAINING'], days: 5, periods: ['EVENING'], meals: 5, usual: ['BREAKFAST', 'LUNCH', 'AFTERNOON_SNACK', 'DINNER', 'SUPPER'], water: 'MORE_THAN_2L',
    health: { exerciseDiscomfort: 'YES', exerciseDiscomfortDetails: 'Leve desconforto no ombro esquerdo em supino com pegada aberta.' },
    trainingGoals: 'Ganho de força nos levantamentos básicos.', challenges: 'Manter a regularidade nas semanas de viagem.' })]] },
  { student: s('rafael.martins'), status: 'COMPLETED', revisions: [[48, answers({ routine: 'MOSTLY_SITTING', level: 'LIGHT', freq: 'ONE_TWO', exp: 'BEGINNER',
    practices: ['WALKING'], days: 3, periods: ['MORNING', 'EVENING'], meals: 3, usual: ['BREAKFAST', 'LUNCH', 'DINNER'], water: 'LESS_THAN_1L',
    avoid: 'Refrigerante (tentando reduzir).', difficulties: 'Belisco muito durante o expediente.',
    health: { professionalRestrictions: 'YES', professionalRestrictionsDetails: 'Médico recomendou evitar impacto alto nas primeiras semanas.' },
    trainingGoals: 'Emagrecimento e melhora do condicionamento.', nutritionGoals: 'Organizar horários das refeições.', expectations: 'Perder 6 kg até o fim do ano.' })]] },
  { student: s('matheus.ribeiro'), status: 'COMPLETED', revisions: [[34, answers({ routine: 'ON_FEET', level: 'MODERATE', freq: 'THREE_FOUR', exp: 'INTERMEDIATE',
    practices: ['RUNNING', 'WEIGHT_TRAINING', 'CYCLING'], days: 4, periods: ['MORNING'], meals: 4, usual: FULL, water: 'FROM_1_TO_2L',
    trainingGoals: 'Resistência para prova de 10 km.', challenges: 'Conciliar corrida e musculação.' })]] },
  { student: s('mariana.costa'), status: 'COMPLETED', revisions: [[41, answers({ routine: 'MIXED', level: 'MODERATE', freq: 'THREE_FOUR', exp: 'INTERMEDIATE',
    practices: ['WEIGHT_TRAINING', 'DANCE'], days: 4, periods: ['AFTERNOON', 'EVENING'], meals: 5, usual: ['BREAKFAST', 'MORNING_SNACK', 'LUNCH', 'AFTERNOON_SNACK', 'DINNER'],
    water: 'FROM_1_TO_2L', restrictions: ['LACTOSE'], restrictionsDetails: 'Intolerância à lactose; usa produtos sem lactose.',
    trainingGoals: 'Hipertrofia de glúteos e posteriores.', nutritionGoals: 'Ajustar as refeições ao treino da tarde.' })]] },
  { student: s('isabela.oliveira'), status: 'COMPLETED', revisions: [[42, answers({ routine: 'MOSTLY_SITTING', level: 'LIGHT', freq: 'ONE_TWO', exp: 'RETURNING',
    practices: ['FUNCTIONAL', 'YOGA_PILATES'], days: 4, periods: ['MORNING'], meals: 4, usual: FULL, water: 'NOT_SURE',
    restrictions: ['VEGETARIAN'], restrictionsDetails: 'Vegetariana há 5 anos.', difficulties: 'Pouco tempo para preparar marmitas.',
    trainingGoals: 'Emagrecimento e mais disposição no dia a dia.', nutritionGoals: 'Garantir proteína suficiente na dieta vegetariana.' })]] },
  { student: s('beatriz.fernandes'), status: 'UPDATED', revisions: [
    [30, answers({ routine: 'MOSTLY_SITTING', level: 'NONE', freq: 'NONE', exp: 'BEGINNER', practices: ['WALKING'], days: 2, periods: ['EVENING'],
      meals: 3, usual: ['BREAKFAST', 'LUNCH', 'DINNER'], water: 'LESS_THAN_1L',
      health: { limitations: 'YES', limitationsDetails: 'Dor lombar recorrente ao ficar muito tempo sentada.' },
      trainingGoals: 'Qualidade de vida e alívio da dor nas costas.' })],
    [9, answers({ routine: 'MOSTLY_SITTING', level: 'LIGHT', freq: 'ONE_TWO', exp: 'BEGINNER', practices: ['WALKING', 'WEIGHT_TRAINING'], days: 3, periods: ['EVENING'],
      meals: 4, usual: FULL, water: 'FROM_1_TO_2L',
      health: { limitations: 'YES', limitationsDetails: 'Dor lombar recorrente, bem menor desde o início dos treinos.' },
      trainingGoals: 'Qualidade de vida e alívio da dor nas costas.', nutritionGoals: 'Incluir um lanche à tarde.' })],
  ] },
  { student: s('analuisa.mendes'), status: 'UPDATED', revisions: [
    [27, answers({ routine: 'ON_FEET', level: 'LIGHT', freq: 'ONE_TWO', exp: 'RETURNING', practices: ['YOGA_PILATES'], days: 2, periods: ['MORNING'],
      meals: 4, usual: FULL, water: 'FROM_1_TO_2L', trainingGoals: 'Fortalecimento muscular e postura.' })],
    [6, answers({ routine: 'ON_FEET', level: 'MODERATE', freq: 'ONE_TWO', exp: 'RETURNING', practices: ['YOGA_PILATES', 'WEIGHT_TRAINING'], days: 2, periods: ['MORNING'],
      meals: 4, usual: FULL, water: 'MORE_THAN_2L', health: { pastInjuries: 'YES', pastInjuriesDetails: 'Tendinite no punho direito (tratada em 2022).' },
      trainingGoals: 'Fortalecimento muscular e postura.', expectations: 'Treinar sem dor e com mais segurança.' })],
  ] },
  // Rascunho: a aluna começou e parou na etapa de alimentação.
  { student: s('camila.rodrigues'), status: 'IN_PROGRESS', step: 'nutrition', draftDaysAgo: 1, draft: {
    general: { dailyRoutine: 'MIXED' },
    activity: { level: 'LIGHT', weeklyFrequency: 'ONE_TWO', experience: 'BEGINNER', practices: ['YOGA_PILATES'], availableDays: 3, preferredPeriods: ['MORNING'] },
  } },
]

/**
 * Nutricionista Demo. `perms` = concedido pelo aluno (titular); ended = vínculo encerrado pelo aluno há N dias;
 * pending = convite aguardando resposta (o aluno demo aceita ao vivo na apresentação); declined = recusado.
 */
export const NUTRITION = [
  { student: s('mariana.costa'), linkedDaysAgo: 38, perms: { measurements: true, activity: true, health: true, nutrition: true } },
  { student: s('isabela.oliveira'), linkedDaysAgo: 35, perms: { measurements: true, activity: true, nutrition: true } },
  { student: s('beatriz.fernandes'), linkedDaysAgo: 20, perms: { nutrition: true } },
  { student: s('analuisa.mendes'), linkedDaysAgo: 15, perms: { measurements: true, activity: true, health: true, nutrition: true } },
  { student: s('rafael.martins'), linkedDaysAgo: 6, perms: {} },
  { student: s('gabriel.monteiro'), linkedDaysAgo: 40, perms: { measurements: true, nutrition: true }, endedDaysAgo: 10 },
  { student: a, pending: true, requestedDaysAgo: 1 },
  { student: s('lucas.almeida'), declined: true, requestedDaysAgo: 25 },
]
