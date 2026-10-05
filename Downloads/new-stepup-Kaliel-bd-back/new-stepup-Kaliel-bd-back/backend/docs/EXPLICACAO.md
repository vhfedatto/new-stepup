> **Atualização (Sprint 2):** o header `X-Personal-Id` e o H2 foram removidos. A identificação agora é por login/JWT
> (`POST /auth/login`), o banco é PostgreSQL e o aluno tem login próprio. Veja `README.md` e `docs/BANCO.md`.

# StepUp — Sprint 1, Back-end B: CRUD de Alunos (S1-B03 / STEP-06)

## 1. O que é a sua entrega

Pelo plano, na Sprint 1 o Back B é dono de **uma** coisa: a API de alunos.
Ela precisa: `POST/GET/GET:id/PUT/DELETE`, usar DTOs, ter validações, respeitar o vínculo com o personal,
e **erros de validação não podem virar 500**. É exatamente isso que está aqui.

| Endpoint | O que faz | Sucesso | Erros tratados |
|---|---|---|---|
| `GET /students` | Lista os alunos do personal logado, por nome | 200 | 401 |
| `GET /students/{id}` | Busca um aluno | 200 | 404, 400 (id não numérico), 401 |
| `POST /students` | Cria aluno | 201 + header `Location` | 400 (validação/JSON), 409 (email repetido) |
| `PUT /students/{id}` | Atualiza campos permitidos | 200 | 400, 404, 409 |
| `DELETE /students/{id}` | Exclui | 204 | 404 |

## 2. Arquitetura em camadas (e por que)

```
Controller  →  Service  →  Repository  →  Banco
  (HTTP)      (regras)     (consultas)
```

- **Controller** (`StudentController`): só fala HTTP. Recebe JSON, dispara validação (`@Valid`),
  pega o id do personal e chama o service. Nenhuma regra de negócio aqui — o plano pede explicitamente
  para o Back B "não acoplar regra de negócio ao Controller".
- **Service** (`StudentService`): as regras. Normaliza email, impede duplicidade, garante que o aluno
  pertence ao personal. `@Transactional` garante que cada operação é atômica.
- **Repository** (`StudentRepository`): interface do Spring Data. Os métodos são gerados pelo nome
  (`findByIdAndPersonalId` vira `SELECT ... WHERE id = ? AND personal_id = ?`).
- **Entity** (`Student`): o mapeamento da tabela. Construtor `protected` vazio é exigência do JPA;
  não tem setters públicos — só o método `update(...)`, que muda apenas o que pode mudar.
  `id`, `personalId` e `createdAt` ficam protegidos (`updatable = false`).

### Por que DTOs (`StudentRequest` / `StudentResponse`)?
- O cliente **não consegue** mandar `id`, `personalId` ou `createdAt` — esses campos nem existem no request.
  Isso bloqueia um personal de "roubar" aluno mandando outro `personalId` no JSON.
- A resposta não expõe detalhes internos (como `personalId`) e não quebra se a entidade mudar.
- Records do Java 17+ deixam isso curto e imutável.

## 3. As decisões importantes (saiba defender na review)

**3.1 Escopo por personal (isolamento de dados).** Toda consulta filtra por `personal_id`.
Se o personal 2 pedir o aluno do personal 1, recebe **404**, não 403. Motivo: 403 confirmaria
que o aluno existe; 404 não vaza nada. Isso já adianta o caso da Sprint 2 "impedir vazamento para aluno/personal errado".

**3.2 `personalId` como `Long`, não `@ManyToOne User`.** A entidade `User` é do Back A e pode mudar de
nome/pacote essa semana. Guardando só o id, seu código não depende do dele. A integridade continua
garantida pela **FK no banco** (`fk_students_personal`). Se o time preferir a relação JPA depois, é troca pequena.

**3.3 Email único por personal.** Dois personais diferentes podem ter o mesmo aluno; o mesmo personal não pode
cadastrar o mesmo email duas vezes. Isso é checado em dois lugares:
- no service (dá uma mensagem amigável, 409);
- na constraint `UNIQUE (personal_id, email)` do banco (rede de segurança para duas requisições simultâneas —
  o handler converte `DataIntegrityViolationException` em 409 em vez de 500).
Email é salvo com `trim` + minúsculas, então `ANA@mail.com` e `ana@mail.com` são o mesmo.

**3.4 Validação no DTO.** `@NotBlank`, `@Email`, `@Size`, `@Pattern` (telefone), `@Past` (nascimento).
Os tamanhos batem com as colunas do banco — se não batessem, um nome de 200 caracteres passaria pela
validação e estouraria no banco como 500.

**3.5 Tratamento global de erros.** `GlobalExceptionHandler` transforma qualquer exceção num JSON padrão:
```json
{ "timestamp": "...", "status": 400, "error": "Bad Request",
  "message": "Dados inválidos", "path": "/students",
  "fieldErrors": { "name": "Nome é obrigatório" } }
```
O front (Front B) pode mostrar `fieldErrors` embaixo de cada campo do formulário. Cobre também JSON malformado
e `/students/abc`. As exceções `NotFoundException`/`ConflictException` estão em `common/` para exercícios e
treinos reutilizarem na Sprint 2.

**3.6 DELETE físico, por enquanto.** Na Sprint 1 não existe nada ligado ao aluno. Na Sprint 2, quando
existirem treinos, o time decide: bloquear com 409 se houver treino, ou cascata. Tem um `TODO` marcando o ponto.

## 4. Dependência da autenticação (o ponto mais importante)

Seu CRUD precisa saber **quem é o personal logado**, mas o login é do Back A e pode não estar pronto.
Solução: a interface `CurrentPersonalProvider`.

- Seu código depende só da interface.
- `DevHeaderCurrentPersonalProvider` (profile `dev`) lê o header `X-Personal-Id` — você testa hoje, sem esperar ninguém.
- Quando o Back A terminar o login, ele cria uma implementação que lê o usuário do `SecurityContext`/JWT,
  e o seu código **não muda uma linha**.

Isso é o "contrato + mock para destravar trabalho paralelo" que o plano pede na seção 12.
**Não deixe o provider de header na apresentação final** — qualquer um mandaria o id de outro personal.
Também cabe ao Back A garantir que só usuários com role PERSONAL acessem `/students/**`.

## 5. Como integrar no projeto

1. Troque `br.com.stepup` pelo pacote base real do projeto, se for diferente.
2. Copie `student/` e `common/` para `src/main/java/...`.
3. Se o Back A já tem um `@RestControllerAdvice`, **junte** os métodos num único arquivo.
4. Migration: combine o número com quem cuida do banco. O arquivo assume `V2__` e que a tabela `users` existe no `V1`.
   Escrito para PostgreSQL (funciona em H2 também). Use `spring.jpa.hibernate.ddl-auto=validate` — o Hibernate confere
   se a entidade bate com a tabela criada pela migration.
5. Dependências necessárias no `pom.xml`: `spring-boot-starter-web`, `spring-boot-starter-data-jpa`,
   `spring-boot-starter-validation`, `flyway-core` (+ `flyway-database-postgresql` em versões novas),
   driver do Postgres e `spring-boot-starter-test`.
6. Abra o PR numa branch própria (ex.: `feature/STEP-06-student-api`) explicando o que mudou e como testar
   (pode colar a seção 6 abaixo).

## 6. Como testar

**Automatizado:** `./mvnw test`
- `StudentServiceTest` (Mockito, sem banco): normalização, duplicidade, isolamento por personal, update, delete inexistente.
- `StudentControllerTest` (MockMvc standalone): status HTTP, validação, JSON malformado, id não numérico, 404, 409, 204.

**Manual / evidência para o QA:** rode com profile `dev` e use `docs/students.http`. Cada requisição já tem um ID
de caso de teste (TC-STUDENT-001 a 010) com o resultado esperado — batem com o S1-Q03 do plano
(criar válido, campo obrigatório, editar, excluir, listar, id inexistente). Tire print das respostas e entregue ao QA.

**Pré-requisito para teste manual:** tem que existir um usuário com `id = 1` em `users` (seed do Banco), senão a FK recusa o insert.

## 7. O que alinhar com o time amanhã cedo

- **Back A:** nome do pacote base, handler global único, quem implementa `CurrentPersonalProvider` real.
- **Banco:** número da migration, nome da tabela `users`, seed de um personal para demo.
- **Front B:** formato do JSON (campos acima) e do erro (`fieldErrors`). Ele pode começar a tela já com esse contrato.
- **Regra em aberto:** aluno também precisa de login (perfil STUDENT) para ver treinos na Sprint 2. Vai precisar de uma
  coluna `user_id` opcional em `students` ligando ao usuário dele — decidam na planning da Sprint 2.
