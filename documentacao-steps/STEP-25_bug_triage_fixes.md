# STEP-25 — Bug triage + fixes

**Projeto:** StepUp  
**Data da triagem:** 04/10/2026  
**Status:** Concluído

## 1. Objetivo

Realizar a triagem final de defeitos do MVP após os STEPs 18, 22, 24 e 26, corrigindo somente problemas funcionais reais ainda abertos.

## 2. Resumo da triagem

Foram revisados os documentos dos STEPs 18, 22, 24 e 26, os bugs já registrados no STEP-22, os resultados de testes, o código atual e os artefatos de teste disponíveis.

Não foi encontrada evidência de bug funcional aberto. Os bugs STAB-001 a STAB-005 do STEP-22 permanecem corrigidos e não foram reabertos. Os resultados anteriores registram 62 testes backend PASS, 4 testes E2E PASS, 23/23 cenários Must Have PASS, 15/15 casos de regressão PASS e build do front PASS.

## 3–6. Bugs, severidade, correções e retestes

| ID | Problema | Severidade | Correção | Reteste | Status |
|---|---|---|---|---|---|
| — | Nenhum bug funcional aberto identificado na triagem. | — | Nenhuma alteração funcional necessária. | STEP-24: 23/23 Must Have PASS e 4 E2E PASS; STEP-26: 15/15 regressões PASS. Build reexecutado neste STEP-25 com PASS. | Encerrado |

### Histórico de correções do STEP-22

STAB-001 (erro silencioso no carregamento de alunos), STAB-002 (tratamento de `204 No Content`), STAB-003 (feedback de erros de API), STAB-004 (respostas JSON inesperadas) e STAB-005 (exclusões concorrentes) foram corrigidos no STEP-22 e confirmados pelos testes posteriores. Não há evidência para reabertura.

## 7. Bugs conhecidos não corrigidos

Nenhum bug funcional conhecido permanece aberto.

## 8. Débitos técnicos

- A política de exclusão física de aluno quando houver treinos vinculados ainda deve ser definida em etapa futura: bloquear com `409` ou adotar cascata. Trata-se de decisão de regra de negócio/documentação, não de defeito observado no escopo atual do MVP.
- A execução dos testes backend e E2E depende de Docker/PostgreSQL, API e navegador compatível com Playwright.

## 9. Problemas de ambiente e bloqueadores

- A ocupação da porta 8080 já registrada nos STEPs 24 e 26 é **PROBLEMA DE AMBIENTE**, não bug funcional. A execução anterior foi repetida em porta alternativa e passou integralmente.
- Nesta sessão, `mvn.cmd test` não pôde concluir porque o Testcontainers não encontrou um ambiente Docker válido: 62 testes foram iniciados, com 0 falhas de assert e 45 erros de infraestrutura. Isso não constitui defeito do produto e não altera a evidência anterior de 62/62 PASS.
- Não há bloqueador crítico ou alto funcional aberto.

## 10. Resultado final da task

- Bugs encontrados: 0 bugs funcionais novos.
- Correções realizadas no STEP-25: nenhuma, pois não havia defeito funcional real aberto.
- Retestes: build do front PASS nesta sessão; E2E, backend e regressão confirmados pelos resultados documentados dos STEPs 24 e 26.
- Bloqueadores críticos/altos: 0.

**Resultado final do STEP-25: CONCLUÍDO — triagem encerrada sem correção funcional necessária e sem bloqueadores críticos/altos.**
