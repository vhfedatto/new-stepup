// v1.1.1 — catálogo de exercícios e plano de importação (sem rede). Rode: npm run test:scripts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { LIMITS, planImport, slugify } from '../lib/exercise-import.mjs'

const catalog = JSON.parse(readFileSync(new URL('../../src/data/exercise-catalog.json', import.meta.url), 'utf8')).exercises
const GROUPS = ['Peito', 'Costas', 'Pernas', 'Ombros', 'Braços', 'Core', 'Cardio']
// equipamentos com ícone em src/utils/visual.tsx (equipmentIcon)
const EQUIPMENT_WITH_ICON = ['Barra', 'Halteres', 'Polia', 'Máquina', 'Barra fixa', 'Banco', 'Peso corporal', 'Esteira', 'Bicicleta ergométrica', 'Elíptico', 'Step']

test('catálogo: campos completos, dentro dos limites da API e classificados', () => {
  assert.ok(catalog.length >= 69)
  for (const e of catalog) {
    assert.ok(e.name && e.name.length <= LIMITS.name, e.slug)
    assert.ok(GROUPS.includes(e.muscleGroup), `${e.name}: grupo ${e.muscleGroup}`)
    assert.ok(e.muscleGroup.length <= LIMITS.muscleGroup)
    assert.ok(e.description && e.description.length <= LIMITS.description, `${e.name}: descrição`)
    assert.ok(EQUIPMENT_WITH_ICON.includes(e.equipment), `${e.name}: equipamento sem ícone (${e.equipment})`)
    assert.ok(Array.isArray(e.steps) && e.steps.length >= 2, `${e.name}: orientações`)
    assert.equal(e.slug, slugify(e.slug), `${e.name}: slug normalizado`)
  }
})

test('catálogo: nenhum nome, slug ou alias aponta para dois exercícios', () => {
  const owner = new Map()
  for (const e of catalog) {
    for (const key of new Set([e.slug, slugify(e.name), ...e.aliases.map(slugify)])) {
      assert.ok(!owner.has(key) || owner.get(key) === e.slug, `"${key}" em ${owner.get(key)} e ${e.slug}`)
      owner.set(key, e.slug)
    }
  }
})

test('catálogo: expansão v1.1.1 presente, e equivalentes existentes não foram duplicados', () => {
  const names = new Set(catalog.map(e => slugify(e.name)))
  for (const name of ['Supino declinado com barra', 'Peck deck', 'Remada cavalinho', 'Face pull', 'Agachamento búlgaro', 'Flexão nórdica',
    'Desenvolvimento Arnold', 'Rosca Scott', 'Tríceps testa', 'Dead bug', 'Russian twist', 'Corrida na esteira', 'Subida no step']) {
    assert.ok(names.has(slugify(name)), name)
  }
  const keyOwner = key => catalog.find(e => [e.slug, slugify(e.name), ...e.aliases.map(slugify)].includes(slugify(key)))?.name
  assert.equal(keyOwner('Tríceps corda'), 'Tríceps na polia')
  assert.equal(keyOwner('Elevação posterior'), 'Crucifixo inverso')
})

test('importação: idempotente, não destrutiva e protegida contra duplicatas', () => {
  const library = [{ id: 5, name: 'Agachamento livre' }, { id: 6, name: 'Supino reto' }, { id: 7, name: 'TRÍCEPS CORDA' }, { id: 8, name: 'Meu exercício' }]
  const first = planImport(catalog, library)
  // "Supino reto" (alias) e "TRÍCEPS CORDA" (alias, outra caixa) contam como existentes
  assert.ok(first.existing.some(x => x.entry.slug === 'supino-reto-com-barra' && x.as === 'Supino reto'))
  assert.ok(first.existing.some(x => x.entry.slug === 'triceps-na-polia'))
  assert.equal(first.existing.length + first.create.length, catalog.length)
  // só os campos do contrato
  for (const body of first.create) assert.deepEqual(Object.keys(body).sort(), ['description', 'muscleGroup', 'name'])
  // segunda rodada, com o que foi criado: nada a criar
  const second = planImport(catalog, [...library, ...first.create.map((body, i) => ({ id: 100 + i, name: body.name }))])
  assert.equal(second.create.length, 0)
  // catálogo com entrada repetida não gera duas criações
  const doubled = planImport([...catalog, { ...catalog[0], slug: 'x-copia', aliases: [] }], [])
  assert.equal(doubled.create.filter(b => b.name === catalog[0].name).length, 1)
})
