# backend-stepup

API do StepUp (Spring Boot 3.5 / Java 21).

## Rodar
- IntelliJ: abrir esta pasta pelo `pom.xml`, rodar `BackendStepupApplication`.
- Terminal: `mvn spring-boot:run`

Sobe em `http://localhost:8080` no profile **dev**: banco H2 em memória (zera a cada restart),
migrations + seed com personais id 1 e 2.

- Health: `GET /actuator/health`
- Console do banco: `http://localhost:8080/h2-console` (JDBC URL `jdbc:h2:mem:stepup`, user `sa`, sem senha)
- Requisições prontas: `docs/students.http` (precisa do header `X-Personal-Id` enquanto não há login)

## Testes
`mvn test`

## Estrutura
Organizado por domínio: `br.com.stepup.<dominio>` (student, e depois exercise, workout...).
Código comum em `br.com.stepup.common` (erros, CORS, identificação do usuário).
Schema do banco só muda por migration nova em `src/main/resources/db/migration`.
