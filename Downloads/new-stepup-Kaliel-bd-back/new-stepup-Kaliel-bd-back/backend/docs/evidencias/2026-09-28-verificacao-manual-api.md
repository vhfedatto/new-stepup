# Verificação manual da API — fluxo principal do MVP

- Data: 2026-09-28 13:40 (horário local)
- Ambiente: backend local (`mvn spring-boot:run`, profile `dev` via `.env`), PostgreSQL 17 via `docker compose`
- Dados: seed de desenvolvimento (`personal@stepup.dev`, `outro@stepup.dev`, `aluno@stepup.dev`)
- Tokens JWT foram truncados neste registro.
- **Escopo:** evidência de API (backend + banco). Não substitui os casos de teste formais do QA
  nem a validação Front → API → Banco (STEPs 09, 17, 18).

Resultado: **29/29** chamadas com o status esperado.

| Passo | Requisição | Esperado | Obtido | OK |
|---|---|---|---|---|
| 01 Health | `GET /actuator/health` | 200 | **200** | ✅ |
| 02 Login personal (senha correta) | `POST /auth/login` | 200 | **200** | ✅ |
| 03 Login personal (senha incorreta) | `POST /auth/login` | 401 | **401** | ✅ |
| 04 /auth/me (personal) | `GET /auth/me` | 200 | **200** | ✅ |
| 05 Criar exercício 1 | `POST /exercises` | 201 | **201** | ✅ |
| 06 Criar exercício 2 | `POST /exercises` | 201 | **201** | ✅ |
| 07 Listar exercícios | `GET /exercises` | 200 | **200** | ✅ |
| 08 Listar alunos do personal (seed: Aluno Demo) | `GET /students` | 200 | **200** | ✅ |
| 09 Criar treino e atribuir ao Aluno Demo | `POST /workouts` | 201 | **201** | ✅ |
| 10 Detalhe do treino (personal) | `GET /workouts/1` | 200 | **200** | ✅ |
| 11 Treinos do Aluno Demo (personal) | `GET /students/1/workouts` | 200 | **200** | ✅ |
| 12 Login aluno | `POST /auth/login` | 200 | **200** | ✅ |
| 13 Aluno lista seus treinos | `GET /me/workouts` | 200 | **200** | ✅ |
| 14 Aluno abre o treino | `GET /me/workouts/1` | 200 | **200** | ✅ |
| 15 Aluno conclui (chave K1) | `POST /me/workouts/1/sessions` | 201 | **201** | ✅ |
| 16 Repetição acidental (mesma chave K1) | `POST /me/workouts/1/sessions` | 200 | **200** | ✅ |
| 17 Nova conclusão (chave K2) | `POST /me/workouts/1/sessions` | 201 | **201** | ✅ |
| 18 Personal consulta conclusões | `GET /workouts/1/sessions` | 200 | **200** | ✅ |
| 19 Sem token | `GET /students` | 401 | **401** | ✅ |
| 20 Aluno em rota de personal | `GET /students` | 403 | **403** | ✅ |
| 21 Personal em rota de aluno | `GET /me/workouts` | 403 | **403** | ✅ |
| 22 Login outro personal | `POST /auth/login` | 200 | **200** | ✅ |
| 23 Outro personal abre o treino | `GET /workouts/1` | 404 | **404** | ✅ |
| 24 Outro personal lista treinos do Aluno Demo | `GET /students/1/workouts` | 404 | **404** | ✅ |
| 25 Conclusão sem Idempotency-Key | `POST /me/workouts/1/sessions` | 400 | **400** | ✅ |
| 26 Treino para aluno inexistente | `POST /workouts` | 404 | **404** | ✅ |
| 27 Treino com séries = 0 | `POST /workouts` | 400 | **400** | ✅ |
| 28 Content-Type text/plain | `POST /exercises` | 415 | **415** | ✅ |
| 29 Treino inexistente (aluno) | `GET /me/workouts/999999` | 404 | **404** | ✅ |

## Detalhe das chamadas

### 01 Health

`GET /actuator/health`

Status: **200** (esperado 200)

```json
{
  "status": "UP"
}
```

### 02 Login personal (senha correta)

`POST /auth/login`  
Headers: `{'Content-Type': 'application/json'}`

Corpo enviado:
```json
{"email": "personal@stepup.dev", "password": "stepup123"}
```

Status: **200** (esperado 200)

```json
{
  "token": "eyJhbGciOiJI…(omitido)",
  "tokenType": "Bearer",
  "expiresAt": "2026-09-29T00:40:30.391243Z",
  "user": {
    "id": 1,
    "name": "Personal Demo",
    "email": "personal@stepup.dev",
    "role": "PERSONAL"
  }
}
```

### 03 Login personal (senha incorreta)

`POST /auth/login`  
Headers: `{'Content-Type': 'application/json'}`

Corpo enviado:
```json
{"email": "personal@stepup.dev", "password": "errada"}
```

Status: **401** (esperado 401)

```json
{
  "timestamp": "2026-09-28T16:40:30.664206300Z",
  "status": 401,
  "error": "Unauthorized",
  "message": "E-mail ou senha inválidos",
  "path": "/auth/login",
  "fieldErrors": {}
}
```

### 04 /auth/me (personal)

`GET /auth/me`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
{
  "id": 1,
  "name": "Personal Demo",
  "email": "personal@stepup.dev",
  "role": "PERSONAL"
}
```

### 05 Criar exercício 1

`POST /exercises`  
Headers: `{'Content-Type': 'application/json', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
{"name": "Agachamento livre", "muscleGroup": "Pernas", "description": "Descer at\u00e9 90 graus"}
```

Status: **201** (esperado 201)

```json
{
  "id": 1,
  "name": "Agachamento livre",
  "muscleGroup": "Pernas",
  "description": "Descer até 90 graus",
  "createdAt": "2026-09-28T16:40:30.737616200Z"
}
```

### 06 Criar exercício 2

`POST /exercises`  
Headers: `{'Content-Type': 'application/json', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
{"name": "Supino reto", "muscleGroup": "Peito"}
```

Status: **201** (esperado 201)

```json
{
  "id": 2,
  "name": "Supino reto",
  "muscleGroup": "Peito",
  "description": null,
  "createdAt": "2026-09-28T16:40:30.804255500Z"
}
```

### 07 Listar exercícios

`GET /exercises`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
[
  {
    "id": 1,
    "name": "Agachamento livre",
    "muscleGroup": "Pernas",
    "description": "Descer até 90 graus",
    "createdAt": "2026-09-28T16:40:30.737616Z"
  },
  {
    "id": 2,
    "name": "Supino reto",
    "muscleGroup": "Peito",
    "description": null,
    "createdAt": "2026-09-28T16:40:30.804256Z"
  }
]
```

### 08 Listar alunos do personal (seed: Aluno Demo)

`GET /students`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
[
  {
    "id": 1,
    "name": "Aluno Demo",
    "email": "aluno@stepup.dev",
    "phone": null,
    "birthDate": null,
    "notes": null,
    "createdAt": "2026-09-28T16:40:22.855108Z",
    "updatedAt": "2026-09-28T16:40:22.855108Z"
  }
]
```

### 09 Criar treino e atribuir ao Aluno Demo

`POST /workouts`  
Headers: `{'Content-Type': 'application/json', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
{"studentId": 1, "name": "Treino A - Inferiores", "exercises": [{"exerciseId": 1, "sets": 4, "repetitions": 10, "restSeconds": 90}, {"exerciseId": 2, "sets": 3, "repetitions": 12}]}
```

Status: **201** (esperado 201)

```json
{
  "id": 1,
  "name": "Treino A - Inferiores",
  "active": true,
  "studentId": 1,
  "studentName": "Aluno Demo",
  "createdAt": "2026-09-28T16:40:30.913228100Z",
  "exercises": [
    {
      "position": 1,
      "exerciseId": 1,
      "name": "Agachamento livre",
      "muscleGroup": "Pernas",
      "sets": 4,
      "repetitions": 10,
      "restSeconds": 90
    },
    {
      "position": 2,
      "exerciseId": 2,
      "name": "Supino reto",
      "muscleGroup": "Peito",
      "sets": 3,
      "repetitions": 12,
      "restSeconds": null
    }
  ]
}
```

### 10 Detalhe do treino (personal)

`GET /workouts/1`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
{
  "id": 1,
  "name": "Treino A - Inferiores",
  "active": true,
  "studentId": 1,
  "studentName": "Aluno Demo",
  "createdAt": "2026-09-28T16:40:30.913228Z",
  "exercises": [
    {
      "position": 1,
      "exerciseId": 1,
      "name": "Agachamento livre",
      "muscleGroup": "Pernas",
      "sets": 4,
      "repetitions": 10,
      "restSeconds": 90
    },
    {
      "position": 2,
      "exerciseId": 2,
      "name": "Supino reto",
      "muscleGroup": "Peito",
      "sets": 3,
      "repetitions": 12,
      "restSeconds": null
    }
  ]
}
```

### 11 Treinos do Aluno Demo (personal)

`GET /students/1/workouts`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
[
  {
    "id": 1,
    "name": "Treino A - Inferiores",
    "active": true,
    "studentId": 1,
    "studentName": "Aluno Demo",
    "createdAt": "2026-09-28T16:40:30.913228Z"
  }
]
```

### 12 Login aluno

`POST /auth/login`  
Headers: `{'Content-Type': 'application/json'}`

Corpo enviado:
```json
{"email": "aluno@stepup.dev", "password": "stepup123"}
```

Status: **200** (esperado 200)

```json
{
  "token": "eyJhbGciOiJI…(omitido)",
  "tokenType": "Bearer",
  "expiresAt": "2026-09-29T00:40:31.115733800Z",
  "user": {
    "id": 3,
    "name": "Aluno Demo",
    "email": "aluno@stepup.dev",
    "role": "STUDENT"
  }
}
```

### 13 Aluno lista seus treinos

`GET /me/workouts`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
[
  {
    "id": 1,
    "name": "Treino A - Inferiores",
    "active": true,
    "studentId": 1,
    "studentName": "Aluno Demo",
    "createdAt": "2026-09-28T16:40:30.913228Z"
  }
]
```

### 14 Aluno abre o treino

`GET /me/workouts/1`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
{
  "id": 1,
  "name": "Treino A - Inferiores",
  "active": true,
  "studentId": 1,
  "studentName": "Aluno Demo",
  "createdAt": "2026-09-28T16:40:30.913228Z",
  "exercises": [
    {
      "position": 1,
      "exerciseId": 1,
      "name": "Agachamento livre",
      "muscleGroup": "Pernas",
      "sets": 4,
      "repetitions": 10,
      "restSeconds": 90
    },
    {
      "position": 2,
      "exerciseId": 2,
      "name": "Supino reto",
      "muscleGroup": "Peito",
      "sets": 3,
      "repetitions": 12,
      "restSeconds": null
    }
  ]
}
```

### 15 Aluno conclui (chave K1)

`POST /me/workouts/1/sessions`  
Headers: `{'Idempotency-Key': '8fc0b470-f698-46f6-aeee-68bdd5739c09', 'Authorization': 'Bearer <token>'}`

Status: **201** (esperado 201)

```json
{
  "id": 1,
  "workoutId": 1,
  "completedAt": "2026-09-28T16:40:31.179739Z"
}
```

### 16 Repetição acidental (mesma chave K1)

`POST /me/workouts/1/sessions`  
Headers: `{'Idempotency-Key': '8fc0b470-f698-46f6-aeee-68bdd5739c09', 'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)  
`Idempotent-Replayed: true`

```json
{
  "id": 1,
  "workoutId": 1,
  "completedAt": "2026-09-28T16:40:31.179739Z"
}
```

### 17 Nova conclusão (chave K2)

`POST /me/workouts/1/sessions`  
Headers: `{'Idempotency-Key': '02c022f1-8832-4f5b-ae5d-2c9c920ee0ad', 'Authorization': 'Bearer <token>'}`

Status: **201** (esperado 201)

```json
{
  "id": 3,
  "workoutId": 1,
  "completedAt": "2026-09-28T16:40:31.242031Z"
}
```

### 18 Personal consulta conclusões

`GET /workouts/1/sessions`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **200** (esperado 200)

```json
[
  {
    "id": 3,
    "workoutId": 1,
    "completedAt": "2026-09-28T16:40:31.242031Z"
  },
  {
    "id": 1,
    "workoutId": 1,
    "completedAt": "2026-09-28T16:40:31.179739Z"
  }
]
```

### 19 Sem token

`GET /students`

Status: **401** (esperado 401)

```json
{
  "timestamp": "2026-09-28T16:40:31.282861200Z",
  "status": 401,
  "error": "Unauthorized",
  "message": "Token ausente, inválido ou expirado",
  "path": "/students",
  "fieldErrors": {}
}
```

### 20 Aluno em rota de personal

`GET /students`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **403** (esperado 403)

```json
{
  "timestamp": "2026-09-28T16:40:31.288692800Z",
  "status": 403,
  "error": "Forbidden",
  "message": "Acesso negado para este perfil",
  "path": "/students",
  "fieldErrors": {}
}
```

### 21 Personal em rota de aluno

`GET /me/workouts`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **403** (esperado 403)

```json
{
  "timestamp": "2026-09-28T16:40:31.294044200Z",
  "status": 403,
  "error": "Forbidden",
  "message": "Acesso negado para este perfil",
  "path": "/me/workouts",
  "fieldErrors": {}
}
```

### 22 Login outro personal

`POST /auth/login`  
Headers: `{'Content-Type': 'application/json'}`

Corpo enviado:
```json
{"email": "outro@stepup.dev", "password": "stepup123"}
```

Status: **200** (esperado 200)

```json
{
  "token": "eyJhbGciOiJI…(omitido)",
  "tokenType": "Bearer",
  "expiresAt": "2026-09-29T00:40:31.363045100Z",
  "user": {
    "id": 2,
    "name": "Outro Personal",
    "email": "outro@stepup.dev",
    "role": "PERSONAL"
  }
}
```

### 23 Outro personal abre o treino

`GET /workouts/1`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **404** (esperado 404)

```json
{
  "timestamp": "2026-09-28T16:40:31.379063800Z",
  "status": 404,
  "error": "Not Found",
  "message": "Treino não encontrado(a) com id 1",
  "path": "/workouts/1",
  "fieldErrors": {}
}
```

### 24 Outro personal lista treinos do Aluno Demo

`GET /students/1/workouts`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **404** (esperado 404)

```json
{
  "timestamp": "2026-09-28T16:40:31.393027500Z",
  "status": 404,
  "error": "Not Found",
  "message": "Aluno não encontrado(a) com id 1",
  "path": "/students/1/workouts",
  "fieldErrors": {}
}
```

### 25 Conclusão sem Idempotency-Key

`POST /me/workouts/1/sessions`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **400** (esperado 400)

```json
{
  "timestamp": "2026-09-28T16:40:31.409443100Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Header 'Idempotency-Key' é obrigatório",
  "path": "/me/workouts/1/sessions",
  "fieldErrors": {}
}
```

### 26 Treino para aluno inexistente

`POST /workouts`  
Headers: `{'Content-Type': 'application/json', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
{"studentId": 999999, "name": "X", "exercises": [{"exerciseId": 1, "sets": 3, "repetitions": 10}]}
```

Status: **404** (esperado 404)

```json
{
  "timestamp": "2026-09-28T16:40:31.425269200Z",
  "status": 404,
  "error": "Not Found",
  "message": "Aluno não encontrado(a) com id 999999",
  "path": "/workouts",
  "fieldErrors": {}
}
```

### 27 Treino com séries = 0

`POST /workouts`  
Headers: `{'Content-Type': 'application/json', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
{"studentId": 1, "name": "X", "exercises": [{"exerciseId": 1, "sets": 0, "repetitions": 10}]}
```

Status: **400** (esperado 400)

```json
{
  "timestamp": "2026-09-28T16:40:31.441115500Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Dados inválidos",
  "path": "/workouts",
  "fieldErrors": {
    "exercises[0].sets": "Séries deve ser pelo menos 1"
  }
}
```

### 28 Content-Type text/plain

`POST /exercises`  
Headers: `{'Content-Type': 'text/plain', 'Authorization': 'Bearer <token>'}`

Corpo enviado:
```json
x
```

Status: **415** (esperado 415)

```json
{
  "timestamp": "2026-09-28T16:40:31.455828600Z",
  "status": 415,
  "error": "Unsupported Media Type",
  "message": "Content-Type 'text/plain;charset=UTF-8' is not supported.",
  "path": "/exercises",
  "fieldErrors": {}
}
```

### 29 Treino inexistente (aluno)

`GET /me/workouts/999999`  
Headers: `{'Authorization': 'Bearer <token>'}`

Status: **404** (esperado 404)

```json
{
  "timestamp": "2026-09-28T16:40:31.471231500Z",
  "status": 404,
  "error": "Not Found",
  "message": "Treino não encontrado(a) com id 999999",
  "path": "/me/workouts/999999",
  "fieldErrors": {}
}
```
