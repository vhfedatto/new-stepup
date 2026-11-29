import { Check, PersonSimpleRun, Wind } from '@phosphor-icons/react'
import { useState } from 'react'
import BackLink from '../components/BackLink'
import BrandMark from '../components/BrandMark'
import { getMotion, getTheme, MotionPreference, setMotion, setTheme, THEMES, ThemeId } from '../services/preferences'
import { getSession, homePathFor } from '../services/session'

/**
 * Configurações do aparelho: tema e movimento. Salvos só neste navegador.
 * v1.1.1: dados pessoais e ficha física ficam em "Meu perfil", nunca aqui.
 */
export default function Settings() {
  const [theme, setThemeState] = useState<ThemeId>(getTheme())
  const [motion, setMotionState] = useState<MotionPreference>(getMotion())
  const role = getSession()?.user.role

  function chooseTheme(id: ThemeId) {
    setThemeState(id)
    setTheme(id)
  }

  function chooseMotion(value: MotionPreference) {
    setMotionState(value)
    setMotion(value)
  }

  return <section className="page-section settings-page">
    <BackLink to={role ? homePathFor(role) : '/login'} label="Início" />
    <header className="settings-header"><h1>Configurações</h1></header>

    <fieldset className="settings-group">
      <legend>Tema</legend>
      <div className="theme-options">
        {THEMES.map(option => <label key={option.id} className={`theme-option${theme === option.id ? ' active' : ''}`} data-preview={option.id}>
          <input type="radio" name="theme" value={option.id} checked={theme === option.id} onChange={() => chooseTheme(option.id)} />
          <span className="theme-preview" data-theme={option.id} aria-hidden="true">
            <span className="theme-preview-band"><BrandMark size={22} /></span>
            <span className="theme-preview-body">
              <span className="theme-preview-line" />
              <span className="theme-preview-line short" />
              <span className="theme-preview-button" />
            </span>
          </span>
          <span className="theme-option-copy">
            <strong>{option.name}{option.id === 'stepup' && <span className="chip">Padrão</span>}</strong>
            <small>{option.description}</small>
          </span>
          <span className="theme-option-check" aria-hidden="true"><Check size={16} weight="bold" /></span>
        </label>)}
      </div>
    </fieldset>

    <fieldset className="settings-group">
      <legend>Movimento</legend>
      <div className="motion-options">
        {([
          { value: 'system', label: 'Animações do sistema', hint: 'Segue a configuração do aparelho', icon: <PersonSimpleRun size={20} weight="duotone" /> },
          { value: 'reduced', label: 'Reduzir animações', hint: 'Transições mínimas em todo o app', icon: <Wind size={20} weight="duotone" /> },
        ] as const).map(option => <label key={option.value} className={`motion-option${motion === option.value ? ' active' : ''}`}>
          <input type="radio" name="motion" value={option.value} checked={motion === option.value} onChange={() => chooseMotion(option.value)} />
          <span className="motion-option-icon" aria-hidden="true">{option.icon}</span>
          <span className="theme-option-copy"><strong>{option.label}</strong><small>{option.hint}</small></span>
          <span className="theme-option-check" aria-hidden="true"><Check size={16} weight="bold" /></span>
        </label>)}
      </div>
    </fieldset>
    <p className="settings-note">Salvo neste navegador.</p>
  </section>
}
