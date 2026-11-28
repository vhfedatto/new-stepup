-- SÓ roda no profile dev (ver application-dev.yml). Dados para demo e testes manuais.
-- Migration REPETÍVEL: o Flyway roda de novo sempre que este arquivo muda, então tudo aqui
-- precisa ser idempotente e seguro num banco que JÁ tem dados.
--
-- Tudo é identificado por E-MAIL, nunca por id fixo: um seed por id sobrescrevia a senha de
-- quem já ocupasse os ids 1..3 e ligava o aluno demo ao personal errado. Os ids gerados
-- variam por banco; consulte-os pela API (GET /students).
--
-- Senha de TODOS os usuários abaixo: stepup123 (hash BCrypt). Apenas desenvolvimento local.
INSERT INTO users (name, email, username, password_hash, role)
VALUES ('Personal Demo', 'personal@stepup.dev', 'stepup.personal', '$2a$10$bq4Iv42DWkCnmkKxGefSBe4Wz.H1TGlQVClxaCMwK5597GDcgMrdK', 'PERSONAL'),
       ('Outro Personal', 'outro@stepup.dev', 'stepup.outro', '$2a$10$bq4Iv42DWkCnmkKxGefSBe4Wz.H1TGlQVClxaCMwK5597GDcgMrdK', 'PERSONAL'),
       ('Ana Beatriz Martins', 'aluno@stepup.dev', 'stepup.aluno', '$2a$10$bq4Iv42DWkCnmkKxGefSBe4Wz.H1TGlQVClxaCMwK5597GDcgMrdK', 'STUDENT')
-- Reexecução: só reativa/restaura a senha das PRÓPRIAS contas demo (mesmo e-mail e mesmo papel).
-- O nome NÃO é sobrescrito em bancos existentes (bancos antigos mantêm "Aluno Demo"; para trocar,
-- use o script opcional scripts/prepare-demo-students.mjs --rename-seed-student).
ON CONFLICT (email) DO UPDATE
    SET password_hash = EXCLUDED.password_hash, active = TRUE
    WHERE users.role = EXCLUDED.role;

-- Aluno Demo pertence ao Personal Demo (se o aluno demo já tiver perfil, nada muda).
-- Vínculo criado pelo personal: visualizar e editar a ficha concedidos (o aluno pode revogar).
INSERT INTO students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements)
SELECT aluno.id, personal.id, 'CREATED', TRUE, TRUE
FROM users aluno, users personal
WHERE aluno.email = 'aluno@stepup.dev' AND aluno.role = 'STUDENT'
  AND personal.email = 'personal@stepup.dev' AND personal.role = 'PERSONAL'
ON CONFLICT DO NOTHING;

UPDATE students SET active = TRUE
WHERE user_id = (SELECT id FROM users WHERE email = 'aluno@stepup.dev' AND role = 'STUDENT');
