// v0.1.2 — regras do backup operacional (sem banco). Rode: npm run test:scripts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backupStamp, countDiff, isSafeDbName, manifestProblems, parseArgs, restoreTargetProblem } from '../lib/backup-rules.mjs'

const SHA = 'a'.repeat(64)
const manifest = { format: 'stepup-backup', file: 'stepup.dump', sha256: SHA, counts: { users: 3, workouts: 5 }, flyway: 13 }

test('restauração nunca vai para o banco principal nem para bancos protegidos', () => {
  for (const name of ['stepup', 'stepup_e2e', 'postgres', 'template0', 'template1']) {
    assert.match(restoreTargetProblem(name), /protegido/)
  }
  // Banco principal com outro nome também é recusado.
  assert.match(restoreTargetProblem('stepup_restore_x', { mainDb: 'stepup_restore_x' }), /protegido/)
})

test('restauração só em banco novo com o prefixo de isolamento', () => {
  assert.equal(restoreTargetProblem('stepup_restore_20261207'), null)
  assert.match(restoreTargetProblem('meu_banco'), /stepup_restore_/)
  assert.match(restoreTargetProblem('stepup_restore_'), /Complete o nome/)
  assert.match(restoreTargetProblem('stepup_restore_a', { existing: ['stepup_restore_a'] }), /já existe/)
  assert.match(restoreTargetProblem(undefined), /--target/)
})

test('nomes de banco com caracteres perigosos são recusados (sem injeção em SQL)', () => {
  for (const name of ['stepup_restore_a;DROP DATABASE stepup', 'Stepup_restore_a', 'stepup_restore_a-b', '"x"', '1abc', '']) {
    assert.equal(isSafeDbName(name), false, name)
    assert.ok(restoreTargetProblem(name), name)
  }
  assert.equal(isSafeDbName('stepup_restore_ok_1'), true)
})

test('diferença de contagens aponta tabela, esperado e obtido', () => {
  assert.deepEqual(countDiff({ a: 1, b: 2 }, { a: 1, b: 2 }), [])
  assert.deepEqual(countDiff({ a: 1, b: 2 }, { a: 1, b: 3, c: 0 }), [
    { table: 'b', expected: 2, actual: 3 },
    { table: 'c', expected: null, actual: 0 },
  ])
  assert.deepEqual(countDiff({ a: 1 }, {}), [{ table: 'a', expected: 1, actual: null }])
})

test('manifesto: confere formato, SHA-256, contagens e versão do Flyway', () => {
  assert.deepEqual(manifestProblems(manifest, SHA), [])
  assert.deepEqual(manifestProblems(manifest, 'b'.repeat(64)), ['SHA-256 não confere: o arquivo foi alterado ou corrompido'])
  assert.deepEqual(manifestProblems(null), ['manifest.json ausente ou ilegível'])
  const broken = manifestProblems({ format: 'x', sha256: 'zz', counts: {}, flyway: '13' })
  assert.equal(broken.length, 5)
})

test('carimbo de pasta e argumentos', () => {
  assert.equal(backupStamp(new Date('2026-12-07T15:30:12.345Z')), '20261207-153012')
  assert.deepEqual(parseArgs(['restore', 'dir', '--target', 'stepup_restore_a', '--keep']), {
    positional: ['restore', 'dir'], options: { target: 'stepup_restore_a', keep: true },
  })
})
