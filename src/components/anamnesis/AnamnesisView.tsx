import { Barbell, BowlFood, FirstAidKit, LockSimple, SunHorizon, Target } from '@phosphor-icons/react'
import { ReactNode } from 'react'
import {
  ACTIVITY_LEVEL, Activity, Answers, DAILY_ROUTINE, EXPERIENCE, General, Goals, Health, labelOf, labelsOf, MEALS, Nutrition,
  PERIODS, PRACTICES, RESTRICTIONS, WATER, WEEKLY_FREQUENCY, YES_NO, YesNo,
} from '../../services/anamnesis'

type Row = [string, ReactNode | null | undefined]

function Rows({ rows }: { rows: Row[] }) {
  const visible = rows.filter(([, value]) => value !== null && value !== undefined && value !== '')
  if (visible.length === 0) return <p className="anamnesis-empty">Sem respostas nesta parte.</p>
  return <dl className="anamnesis-rows">
    {visible.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function yesNo(answer: YesNo | null | undefined, details: string | null | undefined) {
  if (!answer) return null
  const label = labelOf(YES_NO, answer)
  return details ? <>{label}<span className="anamnesis-detail">{details}</span></> : label
}

export const generalRows = (g: General | null | undefined): Row[] => [
  ['Rotina diária', labelOf(DAILY_ROUTINE, g?.dailyRoutine)],
  ['Sobre a rotina', g?.routineNotes],
]

export const activityRows = (a: Activity | null | undefined): Row[] => [
  ['Atividade hoje', labelOf(ACTIVITY_LEVEL, a?.level)],
  ['Frequência semanal', labelOf(WEEKLY_FREQUENCY, a?.weeklyFrequency)],
  ['Experiência', labelOf(EXPERIENCE, a?.experience)],
  ['Atividades', [labelsOf(PRACTICES, a?.practices?.filter(p => p !== 'OTHER')), a?.otherPractice].filter(Boolean).join(', ') || null],
  ['Dias disponíveis', a?.availableDays != null ? `${a.availableDays} por semana` : null],
  ['Períodos', labelsOf(PERIODS, a?.preferredPeriods)],
  ['Observações', a?.notes],
]

export const healthRows = (h: Health | null | undefined): Row[] => [
  ['Limitações físicas', yesNo(h?.limitations, h?.limitationsDetails)],
  ['Lesões anteriores', yesNo(h?.pastInjuries, h?.pastInjuriesDetails)],
  ['Restrições de profissionais', yesNo(h?.professionalRestrictions, h?.professionalRestrictionsDetails)],
  ['Desconforto ao se exercitar', yesNo(h?.exerciseDiscomfort, h?.exerciseDiscomfortDetails)],
  ['Outras informações', h?.otherNotes],
]

export const nutritionRows = (n: Nutrition | null | undefined): Row[] => [
  ['Refeições por dia', n?.mealsPerDay != null ? String(n.mealsPerDay) : null],
  ['Refeições habituais', labelsOf(MEALS, n?.usualMeals)],
  ['Horários', n?.mealTimes],
  ['Preferências', n?.preferences],
  ['Evita', n?.avoidedFoods],
  ['Restrições informadas', [labelsOf(RESTRICTIONS, n?.restrictions), n?.restrictionsDetails].filter(Boolean).join(' — ') || null],
  ['Rotina alimentar', n?.routine],
  ['Água por dia', labelOf(WATER, n?.waterIntake)],
  ['Dificuldades', n?.difficulties],
]

export const goalsRows = (g: Goals | null | undefined): Row[] => [
  ['Objetivos de treino', g?.trainingGoals],
  ['Objetivos com a alimentação', g?.nutritionGoals],
  ['Dificuldades percebidas', g?.challenges],
  ['Expectativas', g?.expectations],
  ['Observações', g?.notes],
]

type Shared = { activity: boolean; health: boolean; nutrition: boolean }

/**
 * Respostas em leitura, agrupadas por parte. Para profissionais, `shared` indica o que o aluno liberou:
 * uma parte não liberada aparece como "não compartilhada" (nunca com conteúdo).
 */
export default function AnamnesisView({ answers, shared }: { answers: Answers; shared?: Shared }) {
  const locked = (key: keyof Shared) => shared !== undefined && !shared[key]
  const sections: { key: string; title: string; icon: ReactNode; rows: Row[]; locked?: boolean }[] = [
    { key: 'general', title: 'Rotina', icon: <SunHorizon size={18} weight="duotone" />, rows: generalRows(answers.general) },
    { key: 'activity', title: 'Atividade física', icon: <Barbell size={18} weight="duotone" />, rows: activityRows(answers.activity), locked: locked('activity') },
    { key: 'health', title: 'Saúde e limitações', icon: <FirstAidKit size={18} weight="duotone" />, rows: healthRows(answers.health), locked: locked('health') },
    { key: 'nutrition', title: 'Alimentação', icon: <BowlFood size={18} weight="duotone" />, rows: nutritionRows(answers.nutrition), locked: locked('nutrition') },
    { key: 'goals', title: 'Objetivos e observações', icon: <Target size={18} weight="duotone" />, rows: goalsRows(answers.goals) },
  ]
  return <div className="anamnesis-view">
    {sections.map(section => <section key={section.key} className="anamnesis-part" aria-label={section.title}>
      <h3>{section.icon}{section.title}</h3>
      {section.locked
        ? <p className="anamnesis-locked"><LockSimple size={15} weight="bold" aria-hidden="true" />Não compartilhado com você.</p>
        : <Rows rows={section.rows} />}
    </section>)}
  </div>
}
