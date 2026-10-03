# STEP-27 — Pacote de Evidências e Resumo de Qualidade

**Projeto:** StepUp  
**Sprint:** Sprint 03 — Qualidade  
**Responsável:** Victor Hugo Fedatto  
**Entrega alvo:** MVP Acadêmico v0.1.0

## 1. Objetivo

Consolidar os resultados finais de qualidade do MVP, incluindo:

- casos executados;
- resultados `PASS / FAIL / BLOCKED`;
- evidências;
- defeitos por severidade;
- correções realizadas;
- retestes;
- riscos conhecidos.

> Este documento deve ser preenchido com resultados reais da execução final. Não registrar testes como aprovados sem execução.

## 2. Resumo executivo

**Versão testada:** v0.1.0  
**Data da rodada:** _preencher_  
**Responsáveis:** _preencher_

O MVP validado cobre o fluxo essencial do StepUp:

**Personal → aluno → exercício → treino → atribuição → Student → conclusão → acompanhamento pelo Personal.**

### Resultado geral

| Indicador | Resultado |
|---|---:|
| Casos executados | _preencher_ |
| PASS | _preencher_ |
| FAIL | _preencher_ |
| BLOCKED | _preencher_ |
| Taxa de aprovação | _preencher_ |
| Bugs encontrados | _preencher_ |
| Bugs corrigidos | _preencher_ |
| Bugs conhecidos abertos | _preencher_ |

## 3. Resultado por área

| Área | PASS | FAIL | BLOCKED | Observação |
|---|---:|---:|---:|---|
| Autenticação | — | — | — | — |
| Alunos | — | — | — | — |
| Exercícios | — | — | — | — |
| Treinos | — | — | — | — |
| Conclusão | — | — | — | — |
| Acompanhamento | — | — | — | — |
| Integração ponta a ponta | — | — | — | — |

## 4. Defeitos encontrados

| ID | Descrição | Severidade | Caso relacionado | Correção | Reteste | Situação |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — |

### Critérios de severidade

- **Crítico:** aplicação não inicia, login impossível, perda de dados ou fluxo central totalmente bloqueado.
- **Alto:** fluxo principal funciona parcialmente ou produz resultado incorreto.
- **Médio:** existe workaround ou o problema afeta comportamento secundário.
- **Baixo:** problema cosmético ou detalhe não bloqueante.

## 5. Evidências

Sugestão de nomenclatura:

```text
evidencias/
├── TC-AUTH-001_login_valido.png
├── TC-STU-001_cadastro_aluno.png
├── TC-EXE-001_cadastro_exercicio.png
├── TC-WRK-001_criacao_treino.png
├── TC-CMP-001_conclusao_treino.png
├── TC-E2E-001_fluxo_completo.mp4
└── testes-backend.log
```

### Registro

| Evidência | Caso | Tipo | Descrição |
|---|---|---|---|
| _preencher_ | _preencher_ | Screenshot / vídeo / log / payload | _preencher_ |

## 6. Retestes e regressão

Após a correção de defeitos críticos ou altos, reexecutar pelo menos:

- [ ] Login.
- [ ] Gestão de alunos.
- [ ] Biblioteca de exercícios.
- [ ] Criação/atribuição de treino.
- [ ] Visualização pelo Student.
- [ ] Conclusão.
- [ ] Acompanhamento pelo Personal.
- [ ] Fluxo ponta a ponta.

**Resultado da regressão:** _preencher_

## 7. Riscos conhecidos e débitos técnicos

Registrar apenas problemas reais ainda existentes.

| Risco / débito | Impacto | Motivo para permanecer aberto | Próxima ação |
|---|---|---|---|
| — | — | — | — |

## 8. Critérios de saída do MVP

| Critério | Situação |
|---|---|
| Aplicação inicia em ambiente de teste | `PENDING` |
| Personal consegue autenticar | `PENDING` |
| Gestão mínima de alunos funciona | `PENDING` |
| Cadastro de exercícios funciona | `PENDING` |
| Criação e atribuição de treino funciona | `PENDING` |
| Student visualiza treino | `PENDING` |
| Student conclui treino | `PENDING` |
| Personal consulta conclusão | `PENDING` |
| Fluxo principal sem erro bloqueante | `PENDING` |
| Casos críticos executados | `PENDING` |
| Bugs críticos/altos corrigidos e retestados | `PENDING` |
| Evidências organizadas | `PENDING` |

## 9. Avaliação final

**Os critérios de saída foram atingidos?**  
_preencher após a rodada final._

**O MVP está apto para demonstração/entrega?**  
_preencher após a rodada final._

**Justificativa:**  
_preencher com base nos resultados reais._

## 10. Dificuldades encontradas

_preencher com dificuldades reais observadas durante integração, testes e estabilização._

## 11. Melhorias para uma próxima rodada

Sugestões a considerar somente se compatíveis com o que ocorreu no projeto:

- iniciar testes ponta a ponta mais cedo;
- automatizar fluxos críticos do front;
- manter evidências vinculadas aos casos desde a implementação;
- ampliar cobertura de acessibilidade e responsividade;
- automatizar o ambiente de teste.

## 12. Conclusão

> Preencher somente após a execução final.

O MVP do StepUp foi submetido a testes funcionais, de integração e regressão sobre o fluxo essencial do produto. Ao final da rodada, foram executados **[X]** casos de teste, com **[X] PASS**, **[X] FAIL** e **[X] BLOCKED**. Foram registrados **[X]** defeitos, dos quais **[X]** foram corrigidos e retestados.

Com base nos critérios de saída definidos, o MVP foi considerado **[APTO / PARCIALMENTE APTO / NÃO APTO]** para demonstração e entrega acadêmica, permanecendo como riscos conhecidos: **[listar, se houver]**.
