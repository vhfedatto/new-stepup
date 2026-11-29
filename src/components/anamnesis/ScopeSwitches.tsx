import { AnamnesisScopes } from '../../services/links'

const ITEMS: { key: keyof AnamnesisScopes; label: string; hint: string }[] = [
  { key: 'activity', label: 'Atividade física', hint: 'Nível, experiência, disponibilidade e objetivos de treino.' },
  { key: 'health', label: 'Saúde e limitações', hint: 'Limitações, lesões e restrições que você informou.' },
  { key: 'nutrition', label: 'Alimentação', hint: 'Refeições, preferências, restrições e objetivos com a alimentação.' },
]

/**
 * Escopos da anamnese de UM vínculo (v0.1.1). Cada parte é liberada separadamente; rotina e observações
 * gerais acompanham qualquer parte liberada. Nada é liberado por aceitar um convite.
 */
export default function ScopeSwitches({ value, disabled, onChange }: { value: AnamnesisScopes; disabled: boolean; onChange: (next: AnamnesisScopes) => void }) {
  return <fieldset className="scope-switches">
    <legend>Anamnese</legend>
    {ITEMS.map(item => <label key={item.key} className="switch">
      <input type="checkbox" role="switch" checked={value[item.key]} disabled={disabled}
        onChange={event => onChange({ ...value, [item.key]: event.target.checked })} />
      <span className="switch-track" aria-hidden="true" />
      <span>{item.label}<small>{item.hint}</small></span>
    </label>)}
    <small className="field-hint">Rotina e observações gerais acompanham qualquer parte liberada.</small>
  </fieldset>
}
