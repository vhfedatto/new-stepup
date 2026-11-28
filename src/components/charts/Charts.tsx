import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react'

/**
 * Gráficos leves em SVG (v0.1.8), sem biblioteca: série única (o título nomeia a série, sem legenda),
 * linha de 2px, barras de até 24px com topo arredondado de 4px ancoradas na base, grade recessiva,
 * tooltip ao passar o mouse/tocar e navegação por setas. Os números ficam em tinta de texto; a cor
 * da série vem de --chart-series. Cada gráfico tem uma tabela equivalente ("Ver dados").
 */

export type ChartPoint = { key: string; label: string; value: number; detail?: string }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => setWidth(Math.floor(entries[0].contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Escala "redonda" para o eixo y: 3 a 5 marcas com passo 1/2/5 × 10^n. */
function niceTicks(min: number, max: number, integer: boolean) {
  if (min === max) { min -= 1; max += 1 }
  const span = max - min
  const raw = span / 4
  const power = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw) ?? raw
  const finalStep = integer ? Math.max(1, Math.round(step)) : step
  const lo = Math.floor(min / finalStep) * finalStep
  const hi = Math.ceil(max / finalStep) * finalStep
  const ticks: number[] = []
  for (let v = lo; v <= hi + finalStep / 1000; v += finalStep) ticks.push(Number(v.toFixed(6)))
  return ticks
}

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
export const formatNumber = (value: number) => number.format(value)

type BaseProps = {
  /** Nome acessível do gráfico (o título visível fica fora, no cartão). */
  label: string
  points: ChartPoint[]
  unit: string
  /** Rótulo da coluna de categoria na tabela ("Data", "Semana"...). */
  categoryLabel: string
  integer?: boolean
  height?: number
  /** Valor com unidade para tooltip/leitor de tela (ex.: "1 treino" / "3 treinos"). */
  formatValue?: (value: number) => string
}

function DataTable({ points, unit, categoryLabel }: Pick<BaseProps, 'points' | 'unit' | 'categoryLabel'>) {
  return <details className="chart-table">
    <summary>Ver dados</summary>
    <div className="chart-table-scroll">
      <table>
        <thead><tr><th scope="col">{categoryLabel}</th><th scope="col">Valor ({unit})</th></tr></thead>
        <tbody>{points.map(point => <tr key={point.key}><th scope="row">{point.label}</th><td>{formatNumber(point.value)}{point.detail ? ` · ${point.detail}` : ''}</td></tr>)}</tbody>
      </table>
    </div>
  </details>
}

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  // Fica dentro da área do gráfico: vira para a esquerda perto da borda direita.
  const left = Math.min(Math.max(x, 64), Math.max(64, width - 64))
  return <div className="chart-tooltip" style={{ left, top: y }} role="presentation">{children}</div>
}

function useActiveIndex(count: number) {
  const [active, setActive] = useState<number | null>(null)
  function onKeyDown(event: KeyboardEvent) {
    if (!count) return
    if (event.key === 'ArrowRight') { event.preventDefault(); setActive(current => current === null ? 0 : Math.min(count - 1, current + 1)) }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); setActive(current => current === null ? count - 1 : Math.max(0, current - 1)) }
    else if (event.key === 'Escape') setActive(null)
  }
  return { active, setActive, onKeyDown }
}

const PAD = { top: 24, right: 14, bottom: 26, left: 40 }

/** Rótulos do eixo x sem colisão: no máximo ~1 a cada 72px, sempre com o último. */
function xLabelIndexes(count: number, plotWidth: number) {
  const max = Math.max(2, Math.floor(plotWidth / 72))
  if (count <= max) return new Set(Array.from({ length: count }, (_, i) => i))
  const step = Math.ceil(count / max)
  const set = new Set<number>()
  for (let i = count - 1; i >= 0; i -= step) set.add(i)
  return set
}

export function LineChart({ label, points, unit, categoryLabel, integer = false, height = 200, formatValue }: BaseProps) {
  const show = formatValue ?? ((value: number) => `${formatNumber(value)} ${unit}`)
  const [ref, width] = useWidth()
  const { active, setActive, onKeyDown } = useActiveIndex(points.length)
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = height - PAD.top - PAD.bottom
  const values = points.map(p => p.value)
  const ticks = niceTicks(Math.min(...values), Math.max(...values), integer)
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('')
  const labels = xLabelIndexes(points.length, plotW)
  const showMarkers = points.length <= 16

  function pick(clientX: number, rect: DOMRect) {
    if (!points.length) return
    const relative = clientX - rect.left - PAD.left
    const index = points.length === 1 ? 0 : Math.round((relative / (plotW || 1)) * (points.length - 1))
    setActive(Math.max(0, Math.min(points.length - 1, index)))
  }

  const current = active !== null ? points[active] : null
  return <div className="chart">
    <div className="chart-canvas" ref={ref} style={{ height }}
      tabIndex={0} role="img" aria-label={`${label}. ${points.length} pontos; use as setas para percorrer.`}
      onKeyDown={onKeyDown} onBlur={() => setActive(null)}
      onPointerMove={event => pick(event.clientX, event.currentTarget.getBoundingClientRect())}
      onPointerDown={event => pick(event.clientX, event.currentTarget.getBoundingClientRect())}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null) }}>
      {width > 0 && <svg width={width} height={height} aria-hidden="true" focusable="false">
        {ticks.map(t => <g key={t} className="chart-grid">
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
          <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{formatNumber(t)}</text>
        </g>)}
        {/* Unidade do eixo y (v0.1.9), acima da escala. */}
        <text className="chart-unit" x={PAD.left - 8} y={9} textAnchor="end">{unit}</text>
        {points.map((p, i) => labels.has(i) && <text key={p.key} className="chart-axis" x={x(i)} y={height - 8} textAnchor={points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{p.label}</text>)}
        {current && active !== null && <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />}
        {points.length > 1 && <path className="chart-line" d={path} />}
        {points.map((p, i) => (showMarkers || i === points.length - 1 || i === active) && <circle key={p.key} className={`chart-dot${i === active ? ' active' : ''}`} cx={x(i)} cy={y(p.value)} r={i === active ? 5 : 4} />)}
      </svg>}
      {current && active !== null && <Tooltip x={x(active)} y={y(current.value)} width={width}>
        <strong>{show(current.value)}</strong><span>{current.label}{current.detail ? ` · ${current.detail}` : ''}</span>
      </Tooltip>}
    </div>
    <span className="visually-hidden" aria-live="polite">{current ? `${current.label}: ${show(current.value)}` : ''}</span>
    <DataTable points={points} unit={unit} categoryLabel={categoryLabel} />
  </div>
}

export function BarChart({ label, points, unit, categoryLabel, height = 180, formatValue }: BaseProps) {
  const show = formatValue ?? ((value: number) => `${formatNumber(value)} ${unit}`)
  const [ref, width] = useWidth()
  const { active, setActive, onKeyDown } = useActiveIndex(points.length)
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = height - PAD.top - PAD.bottom
  const ticks = niceTicks(0, Math.max(1, ...points.map(p => p.value)), true)
  const hi = ticks[ticks.length - 1]
  const band = points.length ? plotW / points.length : 0
  const barW = Math.max(4, Math.min(24, band - 2))
  const y = (v: number) => PAD.top + plotH - (v / (hi || 1)) * plotH
  const base = PAD.top + plotH
  const labels = xLabelIndexes(points.length, plotW)
  const current = active !== null ? points[active] : null

  /** Retângulo com só o topo arredondado (4px): a ponta de dado é a que tem raio; a base fica reta. */
  function bar(cx: number, value: number) {
    const top = y(value)
    const h = base - top
    if (h <= 0) return ''
    const r = Math.min(4, barW / 2, h)
    const left = cx - barW / 2
    const right = cx + barW / 2
    return `M${left},${base}V${top + r}Q${left},${top} ${left + r},${top}H${right - r}Q${right},${top} ${right},${top + r}V${base}Z`
  }

  return <div className="chart">
    <div className="chart-canvas" ref={ref} style={{ height }}
      tabIndex={0} role="img" aria-label={`${label}. ${points.length} barras; use as setas para percorrer.`}
      onKeyDown={onKeyDown} onBlur={() => setActive(null)}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null) }}>
      {width > 0 && <svg width={width} height={height} aria-hidden="true" focusable="false">
        {ticks.map(t => <g key={t} className="chart-grid">
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
          <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{formatNumber(t)}</text>
        </g>)}
        {/* Unidade do eixo y (v0.1.9), acima da escala. */}
        <text className="chart-unit" x={PAD.left - 8} y={9} textAnchor="end">{unit}</text>
        {points.map((p, i) => {
          const cx = PAD.left + band * i + band / 2
          return <g key={p.key}>
            {/* Alvo de toque: a faixa inteira da categoria, maior que a barra. */}
            <rect className="chart-hit" x={PAD.left + band * i} y={PAD.top} width={band} height={plotH}
              onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />
            {p.value > 0 && <path className={`chart-bar${i === active ? ' active' : ''}`} d={bar(cx, p.value)} />}
            {labels.has(i) && <text className="chart-axis" x={cx} y={height - 8} textAnchor="middle">{p.label}</text>}
          </g>
        })}
        <line className="chart-baseline" x1={PAD.left} x2={width - PAD.right} y1={base} y2={base} />
      </svg>}
      {current && active !== null && <Tooltip x={PAD.left + band * active + band / 2} y={y(current.value)} width={width}>
        <strong>{show(current.value)}</strong><span>{current.detail ?? current.label}</span>
      </Tooltip>}
    </div>
    <span className="visually-hidden" aria-live="polite">{current ? `${current.detail ?? current.label}: ${show(current.value)}` : ''}</span>
    <DataTable points={points} unit={unit} categoryLabel={categoryLabel} />
  </div>
}
