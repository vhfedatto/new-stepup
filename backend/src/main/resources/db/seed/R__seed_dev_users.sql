-- SÓ roda no profile dev (ver application-dev.yml). Dados para demo e testes manuais.
-- password_hash é placeholder: o Back A troca quando o login real existir.
INSERT INTO users (id, name, email, password_hash, role)
VALUES (1, 'Personal Demo', 'personal@stepup.dev', 'TROCAR_PELO_BACK_A', 'PERSONAL'),
       (2, 'Outro Personal', 'outro@stepup.dev', 'TROCAR_PELO_BACK_A', 'PERSONAL');

-- Como inserimos ids manualmente, empurra o contador para não colidir depois.
ALTER TABLE users ALTER COLUMN id RESTART WITH 100;
