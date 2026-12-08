# StepUp — Student Experience & Workout Player

Esta entrega corrige a experiência do aluno no desktop, estabiliza os acordeões do Início e cria o **Workout Player**, a execução guiada aberta por "Iniciar treino". Não houve commit, push, branch, reset, merge, rebase nem cherry-pick. O banco da demonstração (`stepup`) não foi tocado. Todos os testes rodaram no ambiente isolado (API 8081, banco `stepup_e2e`, preview 4173) e no Testcontainers.

> **Para versionar:** `src/components/RestTimer.tsx` e `src/components/CompleteAction.tsx` foram **apagados** do disco, mas a remoção não foi adicionada ao índice (`git status` mostra ` D`). Os arquivos novos estão listados na seção 8 e na seção 10.

## 1. Problemas visuais corrigidos

A causa de cada problema foi medida no navegador, em 360, 390, 768, 1200, 1440 e 1920 px. Nenhuma correção usou `width: 100%` indiscriminado, e a coluna da página continua limitada a 1040 px em 1440 e 1920 (não estica em telas largas).

| Problema | Causa real | Correção |
|---|---|---|
| Banner "Próximo treino" mais estreito que a coluna no desktop | `.next-workout { max-width: 560px }`, uma regra antiga de quando o Início era uma coluna estreita | Regra removida; o banner ocupa a coluna da página. Medido: largura do banner = largura da seção em todas as larguras |
| Atalhos (Histórico, Minha evolução, Ficha física) com item órfão | `.home-shortcuts { max-width: 560px }` com grade automática: 2 colunas + 1 item sozinho na linha de baixo | Limite removido e grade fixa de **3 colunas** em todas as larguras: blocos verticais no celular e subtítulo a partir de 600 px. Medido: 3 itens no mesmo `top`, larguras iguais (±1 px) |
| Cards de "Meus treinos" com alturas diferentes na mesma linha | O wrapper `role="listitem"` não esticava, então cada card tinha a altura do próprio conteúdo | `listitem` com `display: grid` (o card estica) e cartão em três partes (`top`, `body`, `foot`), com o rodapé preso embaixo (`margin-top: auto`) e o título limitado a 2 linhas |
| "Iniciar treino" estreito no desktop e escondido no celular | `.complete-panel` com `max-width` 420/520 px; no celular, o botão ficava no fim da lista, atrás da navegação inferior | `.complete-panel` removido; novo `.start-panel` fixo (`sticky`) acima da navegação inferior no celular (82 px), em 600–899 px (84 px) e no rodapé da coluna no desktop (20 px). Fica estático em telas baixas (`max-height: 520px`) |
| Rolagem horizontal | Não havia, e continua sem haver | Verificado em todas as larguras (`scrollWidth <= innerWidth`) |

## 2. Causa do bug do acordeão

"De vínculos encerrados" e "Arquivados" pareciam abrir e fechar sozinhos. A medição quadro a quadro mostrou o que acontecia:

1. No clique, a seção crescia de **68 para 140 px**, porque um esqueleto de carregamento era montado.
2. Cerca de **35 ms depois**, a resposta chegava (lista vazia), o esqueleto era trocado por um "Nada por aqui." minúsculo e a seção **encolhia para 85 px**.
3. Com a resposta rápida, o usuário via um salto para cima e depois para baixo, que parecia abrir e fechar.

Além disso, o painel só era montado quando aberto: cada abertura recriava o conteúdo e buscava a lista de novo do zero.

**Correção em `src/pages/MyWorkouts.tsx`, componente `OtherWorkouts`:**

- O painel fica **sempre montado**. Abre e fecha pela altura (`grid-template-rows: 0fr → 1fr`) e usa `inert` e `aria-hidden` quando fechado, com `aria-expanded` e `aria-controls` no botão.
- "Carregando treinos..." só aparece se a resposta demorar mais de **250 ms** (`LOADING_DELAY_MS`) e tem a **mesma altura** do estado vazio.
- O estado vazio tem um texto estável e útil para cada status (`OTHER_EMPTY`), por exemplo "Nenhum treino arquivado" ou "Nenhum treino de vínculos encerrados".
- A lista carregada fica guardada: reabrir mostra o conteúdo na hora e atualiza em silêncio. O contador aparece no botão quando há itens.
- `prefers-reduced-motion` desliga a transição.

O E2E novo amostra a altura do painel a cada quadro por 1,2 s depois do clique. A altura **só cresce** (abertura) e depois fica parada. O comportamento antigo (140 → 85 px) reprovaria esse teste.

## 3. Nova responsividade

**Início (`/my-workouts`)**

- O banner ocupa a coluna inteira. Os 3 atalhos ficam numa linha, e os cards ficam com altura igual em cada linha.
- Os acordeões ficam agrupados (`.other-workouts-group`).

**Detalhe do treino (`/my-workouts/:id`)**

- **Sem sessão em andamento:** lista "Siga a ordem" e painel fixo "Pronto para começar?", com o resumo da prescrição e o botão **Iniciar treino**.
- **Com sessão em andamento:** cartão "Treino em andamento", com o progresso, **Continuar treino**, a situação de cada exercício e "Descartar sessão".

**Player (`/my-workouts/:id/play`)**

- Abre numa tela própria, sem barra lateral e sem navegação inferior (`.focus-shell` em `AppLayout`).
- **Celular:** cabeçalho fixo (sair, treino, "Exercício N de T", sequência em folha), conteúdo do exercício e um painel inferior fixo com o cronômetro e as ações.
- **900 px ou mais:** sequência numa coluna lateral de 300 px e conteúdo ao lado, com no máximo 1360 px.
- **1200 px ou mais:** o conteúdo se divide em exercício e painel de controle (340–400 px, fixo ao rolar). No painel estreito, o registro da série usa uma coluna só.
- As telas de "concluído" e de "nenhum treino em andamento" ficam centralizadas.

## 4. Fluxo do player

1. **Detalhe → Iniciar treino.** Cria a sessão (`POST /me/workouts/{id}/execution`, que também retoma uma sessão existente) e abre `/play`. Se o treino já está em andamento, o Início e o detalhe oferecem **Continuar treino**.
2. **Exercício em exibição.** Mostra a arte do grupo muscular (`ExerciseArt`), o grupo, o equipamento e o nome. Abaixo vêm "Série N de M" com pontos, a prescrição (séries, repetições, **carga planejada** quando existe, descanso ou "Livre"), a observação do personal, as séries já registradas e "Como executar" (passos do catálogo).
3. **Iniciar série N.** O cronômetro progressivo começa e pode ser pausado, retomado ou cancelado.
4. **Concluir série.** Abre "Como foi a série N?", com o prescrito preenchido. Dá para confirmar em um toque ou ajustar (seção 7). Salvar grava **só essa série** no servidor.
5. **Descanso.** Começa sozinho depois de salvar, se o exercício tem descanso prescrito. A **próxima série nunca começa sozinha**: no fim aparece "Descanso encerrado" e o botão **Iniciar série N**.
6. **Última série planejada.** O botão vira **Salvar e concluir exercício**: o mesmo toque salva e conclui. O player avisa ("Supino concluído · 3 séries") e mostra o próximo exercício pendente.
7. **Navegação.** "Anterior" e "Próximo", a sequência (lateral ou em folha) e "Próximo exercício" só **trocam o exercício em exibição**: nunca concluem nada. Um exercício não visitado continua pendente.
8. **Não vou fazer.** Pede confirmação ("Marcar como não feito"). Dá para desfazer com "Fazer agora" até finalizar.
9. **Correções.** "Corrigir séries" ou "Revisar séries" abrem uma folha com o editor existente (`ExecutionExercise`: séries, carga, RPE/RIR, observação). Também há **Série extra** e **Reabrir exercício**.
10. **Finalizar treino.** Aparece quando todos os exercícios foram resolvidos (feitos ou "não feitos") e pelo menos um foi feito. Usa `Idempotency-Key` e uma trava contra duplo toque. A tela final mostra **só números reais**: exercícios feitos, séries registradas, duração da sessão (início → conclusão), tempo cronometrado (quando houver séries cronometradas, com "X de Y séries") e volume (só séries com carga). **Não há calorias.** Os links levam ao detalhe da sessão, à evolução e aos treinos.
11. **Sair (X).** Volta ao detalhe. O progresso está no servidor e os cronômetros continuam pelo relógio (seção 6).

Se outra aba ou aparelho finalizar ou descartar a sessão, a próxima ação recebe **409**. O player relê o servidor e mostra "Este treino não está mais em andamento", sem recriar a sessão nem gravar a série.

## 5. Estados de execução

**Servidor (fonte da verdade, inalterado)**

- **Sessão:** `IN_PROGRESS → COMPLETED` (finalizar) ou cancelada (descartar). Um índice único parcial garante **no máximo 1 sessão em andamento por treino**.
- **Exercício:** pendente, `done` ou `skipped`, com as séries gravadas (`execution_sets`).

**Player (fase do exercício em exibição, calculada em `phaseOf`)**

| Fase | Quando | Ações |
|---|---|---|
| `ready` | Pendente, sem temporizador | Iniciar série N · Registrar sem cronômetro · Não vou fazer |
| `work` | Cronômetro da série aberto | Concluir série · Pausar/Retomar · Cancelar cronômetro |
| `log` | Formulário da série aberto | Voltar · Salvar série N / Salvar e concluir exercício |
| `rest` | Descanso contando ou encerrado | Pausar/Retomar · Reiniciar · Pular descanso → (encerrado) Iniciar série N |
| `all-sets` | Todas as séries salvas, exercício ainda aberto (ex.: correção) | Concluir exercício · Série extra · Revisar séries |
| `done` | Concluído | Próximo exercício · Corrigir séries · Série extra · Reabrir exercício |
| `skipped` | Não feito | Próximo exercício · Fazer agora |

Só pode haver **um temporizador** por sessão. Se ele está em outro exercício, uma faixa avisa, por exemplo "Descanso de Supino: 00:42 · Voltar". Começar uma série em outro exercício com um cronômetro de série aberto pede confirmação, porque o tempo medido seria descartado.

## 6. Cronômetro e timer

A lógica fica em **`src/services/playerClock.ts`** (funções puras, sem React, com testes unitários). A persistência fica em `src/components/player/usePlayerClock.ts`.

- **Baseado em instantes, nunca em contagem de ticks.**
  - **Série:** `startedAt` mais `accumulatedMs`. Pausar acumula o trecho corrido e zera `startedAt`; o tempo pausado não conta.
  - **Descanso:** `endsAt` (instante de término) mais `remainingMs` quando pausado.
  - **Exibição:** o valor é sempre recalculado de `Date.now()`. O intervalo de 250 ms só repinta.
- **Sobrevive a recarregar, aba em segundo plano e tela bloqueada.**
  - O estado fica em `localStorage` (`stepup.player.<executionId>`).
  - Ao voltar (`visibilitychange` ou `focus`), a tela recalcula pelo relógio. Um descanso que terminou com o aparelho bloqueado aparece como "Descanso encerrado".
- **Nunca negativo e nunca acima do prescrito.** `restRemainingMs` fica preso em `[0, duração]`, mesmo se o relógio do aparelho voltar no tempo. A contagem progressiva nunca é negativa.
- **Sem vazamento.** O intervalo só existe enquanto algo corre (`isTicking`) e é limpo ao pausar, terminar ou desmontar.
- **Sem duração máxima inventada.** O descanso usa o `restSeconds` prescrito. O único teto é técnico: 6 h, o limite de `duration_seconds` no banco. Um estado local com mais de 6 h sem uso é descartado e o player volta para "pronto".
- **Reconciliação com o servidor (`reconcile`).** Se a série do cronômetro já foi salva (em outro aparelho) ou o exercício foi concluído ou pulado, o temporizador local é descartado.
- **Nada é registrado por tempo.** O cronômetro não salva a série, o fim do descanso não inicia a próxima e nenhum exercício é concluído automaticamente.
- **Acessibilidade.** O relógio tem `role="timer"` com rótulo falado (por exemplo "Descanso: 40 segundos restantes"). Início, salvamento e fim do descanso são anunciados em `aria-live="polite"`. A animação de pulso respeita `prefers-reduced-motion`.
- **Formato.** `mm:ss`, ou `h:mm:ss` a partir de 1 h. O regressivo arredonda para cima: 0,4 s mostra 00:01, nunca 00:00 antes do fim.
- **Sem countdown de duração.** O modelo não tem exercícios por tempo (ver seção 11), então o player não tem esse modo.

## 7. Registro por série

- **Uma série por vez**, gravada ao confirmar (`PUT /me/workouts/{id}/execution/exercises/{pos}/sets/{n}`). Salvar a mesma série de novo **atualiza** o registro, sem duplicar.
- **Valores iniciais (`SetLogForm`):**
  - **Repetições:** as prescritas. Numa série extra, as da série anterior.
  - **Carga:** a da série anterior a partir da 2ª série. Na 1ª, a **carga planejada**. Sem carga planejada, começa em **"Não informar"**. A carga nunca é inventada.
- **Ajustes:**
  - Repetições com botões −/+ (1 a 500).
  - Carga em três modos: **Com carga** (valor, ±1 kg ou ±5 lb, kg/lb), **Sem carga extra** (peso corporal) e **Não informar**.
  - **RPE/RIR** opcionais, mantendo o que já existia no registro antigo.
  - **Observação** opcional na última série do exercício.
- **Planejado × usado:**
  - A carga **planejada** é do exercício (`prescribedLoad`) e aparece como "Carga planejada" e como "Planejado: 20 kg" no formulário.
  - A carga **usada** é de cada série (`loadType` NONE/WEIGHT/vazio, valor e unidade).
  - O volume só conta séries com carga informada. "Sem carga extra" e "não informada" ficam fora, nunca como 0.
- **Duração da série** (`durationSeconds`): só é enviada quando a série foi cronometrada (mínimo 1 s). "Registrar sem cronômetro" grava a duração vazia.
- **Histórico:** o detalhe da sessão (`ExecutionDetailView`) mostra a coluna **Tempo** só nos exercícios com alguma série cronometrada. Sessões antigas ficam iguais.

## 8. Mudanças no backend

Foram mudanças incrementais. Nenhum contrato existente mudou: os campos novos são opcionais e ficam no fim.

| Arquivo | Mudança |
|---|---|
| `execution/ExecutionSet.java` | Campo `durationSeconds` (`duration_seconds`). `recordDuration(null)` mantém o valor que já existe, então corrigir reps ou carga não apaga a duração |
| `execution/ExecutionExercise.java` | `saveSet(n, values, durationSeconds)`. A versão antiga delega para ela com `null` |
| `execution/dto/SetRequest.java` | `durationSeconds` opcional, `@Min(1) @Max(21600)`. O construtor antigo de 6 argumentos continua existindo |
| `execution/dto/ExecutionResponse.java` | `SetView.durationSeconds`, nulo nas séries antigas |
| `execution/ExecutionService.java` | Repassa `durationSeconds` ao salvar a série |

**Sem mudança** (já existiam e foram reaproveitados):

- Os endpoints de execução, a trava `SELECT ... FOR UPDATE` por treino, a sessão única em andamento e a idempotência de `finish`.
- A regra de que só `ROLE_STUDENT` acessa `/me/**`. Um **Personal não executa pelo aluno**: a API devolve 403 e a rota `/play` fica no grupo STUDENT do front.
- O 404 para aluno alheio e para treino arquivado, e o 409 para ação em sessão finalizada.

## 9. Migrations

**`V14__execution_set_duration.sql`**

```sql
ALTER TABLE execution_sets ADD COLUMN duration_seconds INTEGER;
ALTER TABLE execution_sets ADD CONSTRAINT ck_execution_sets_duration
    CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 1 AND 21600);
COMMENT ON COLUMN execution_sets.duration_seconds IS ...;
```

- A coluna é anulável e **não preenche nada retroativamente**: as séries antigas ficam com duração vazia. Os testes de upgrade V13 → V14 confirmam isso.
- O banco **E2E** (`stepup_e2e`) já está na V14, porque o backend de testes subiu com o código novo.
- O banco da **demonstração** (`stepup`) **não foi alterado**. Ele recebe a V14 quando o backend do Docker for recompilado e reiniciado. Antes disso, faça o backup verificado:

  ```powershell
  docker compose up -d --wait --wait-timeout 120 db
  npm.cmd run backup
  npm.cmd run docker:up
  ```

## 10. Testes

Todos foram executados de verdade nesta entrega, contra o ambiente isolado.

| Suíte | Comando | Resultado |
|---|---|---|
| Backend completo (Testcontainers, PostgreSQL 17) | `cd backend; ./mvnw.cmd -q test` | **154 testes, 0 falhas, 0 erros** (21 classes) |
| Unitários do front (`playerClock` + scripts) | `npm run test:scripts` | **28 pass, 0 fail** |
| Tipos + build de produção | `npx tsc -b`, `npm run build`, `npm run build:e2e` | OK |
| E2E Playwright (preview 4173 → API 8081 / `stepup_e2e`) | `npx playwright test` | **28 passed, 0 failed** (8 arquivos; rodada final completa depois de todas as mudanças) |

**Novos ou atualizados no backend**

- `flow/WorkoutPlayerIntegrationTest` (novo, 5 testes):
  - **Registro de série:** carga e duração gravadas; regravar não duplica e mantém a duração; peso corporal (NONE).
  - **Ciclo da sessão:** concluir duas vezes; `finish` idempotente (1 sessão); salvar depois de finalizar → 409; o personal vê as durações.
  - **Validação:** duração 0 ou 21601 → 400; pular a numeração das séries → 409.
  - **Segurança:** outro aluno → 404; personal → 403; treino arquivado → 404.
  - **Concorrência:** 4 gravações paralelas da mesma série → 1 linha; 4 inícios paralelos → exatamente um 201.
  - **Compatibilidade:** contratos antigos funcionam sem a duração.
- `MigrationUpgradeIntegrationTest`: V13 com séries → V14 preserva tudo, não inventa duração e a constraint recusa 0, −5 e 21601.
- `SchemaMigrationIntegrationTest`: versão 14 esperada.

**Unitários `scripts/test/player-clock.test.mjs`** (10 testes)

- Início, pausa e retomada da série, sem contar o tempo pausado.
- Descanso com pausa, reinício e fim; nunca negativo, nem com o relógio voltando no tempo.
- Duração mínima e máxima.
- Formatação.
- Estado antigo (6 h), corrompido ou de outra execução.
- Reconciliação com o servidor.

**E2E novo `e2e/workout-player.spec.ts`**

- **Acordeões:** abrem, ficam abertos, mostram o vazio estável, a altura nunca diminui, fecham e reabrem.
- **1440 px:** banner = largura da coluna, 3 atalhos alinhados e de mesma largura, cards da mesma altura por linha, sem rolagem horizontal.
- **390 px:** "Iniciar treino" fica acima da navegação inferior, e o último exercício da lista termina acima do painel fixo.
- **Player:**
  - Navegar não grava nada no servidor.
  - Cancelar "Não vou fazer" mantém o exercício pendente.
  - Série com "Não informar".
  - Progresso no cabeçalho.
  - Personal barrado na rota e na API (403).
  - **Duplo clique** em Finalizar → `completionCount = 1`, 1 item no histórico e nenhuma sessão em andamento.

**E2E reescritos para o player** (a execução saiu da página de detalhe):

- `student-experience`:
  - Cronômetro com `page.clock`: 00:05 → pausa → continua em 00:05.
  - Descanso automático 01:00 → 00:55; pausa, retomada, reinício e pular.
  - Sair com o descanso correndo e voltar: "Descanso encerrado", **sem iniciar a série 3 sozinho** e com 2 séries no servidor.
  - Duração gravada = 8 s (sem o tempo pausado).
  - O histórico mostra a coluna Tempo.
  - Ajuste de repetições, correção pela folha, retomada pelo Início e finalização.
- `independent-training`:
  - Carga planejada × usada (42,5 kg com RPE 8 e RIR 2).
  - Recarregar **durante o descanso**.
  - Carga sugerida = a da série anterior.
  - "Não vou fazer" com confirmação; volume final 1.185 kg.
- `student-tracking`, `main-flow`, `stability`: os mesmos fluxos pelo player. Em `stability`, o 409 de "finalizado em outro aparelho" não cria sessão fantasma (GET → 204).
- Helper compartilhado: `e2e/support/player.ts`.

**Verificação visual** (Chrome headless, capturas analisadas)

- Início e detalhe em 360, 390, 768, 1200, 1440 e 1920 px.
- Player em 360, 390, 768, 1200, 1440 e 1920 px, nas fases pronto, série, registro, descanso, encerrado, concluído e tela final.

## 11. Limitações

- **Descanso entre exercícios:** o modelo tem **um** campo de descanso por exercício (`restSeconds`), usado entre as séries desse exercício. Não existe um descanso entre exercícios configurável, então o player mostra o próximo exercício direto, sem timer. A semântica atual foi mantida, sem campo inventado.
- **Sem exercícios por duração:** prancha e cardio são registrados em repetições. Por isso não há contagem regressiva de duração.
- **Carga planejada é por exercício**, não por série (sem pirâmide prescrita). A carga usada é por série.
- **Sem imagens ou vídeos de exercício:** o player usa a ilustração por grupo muscular (`ExerciseArt`) e os passos "Como executar" do catálogo, quando existem.
- **Tempo cronometrado** é o tempo de trabalho da série medido no aparelho. As séries registradas sem cronômetro, e todas as anteriores à V14, não têm duração, e isso não é estimado.
- **Estado do temporizador por aparelho:** o progresso (séries, concluído, não feito) é sincronizado pelo servidor. O cronômetro ou descanso **em curso** vive no `localStorage` do aparelho onde começou. Em outro aparelho, a sessão é retomada no ponto salvo, sem esse timer.
- **Ação concorrente em duas abas:** o servidor trava e responde 409 (ou atualiza a mesma série). A outra aba só se atualiza na próxima ação ou ao recarregar; não há push em tempo real.
- **Banco da demonstração na V13** até o próximo `docker:up` (seção 9).
- **Limpeza pendente:** `RestTimer.tsx` e `CompleteAction.tsx` saíram, mas regras CSS que só eles usavam ficaram em `global.css`: `.rest-timer`, `.rest-*`, `.complete-check`, `.complete-cta-copy`, `.complete-cta-done`, `.complete-hint` e `.finish-summary`. São inofensivas e podem ser removidas numa limpeza dedicada.
- **Não testado:** dispositivos físicos, Safari/iOS e Firefox (os testes usam Chrome) e leitores de tela reais (só os atributos ARIA foram verificados). A tela bloqueada foi simulada por `page.clock` e por recarga, sem um aparelho real bloqueado.
