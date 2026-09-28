package br.com.stepup.common.db;

import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

/**
 * Flyway callback: imediatamente antes de aplicar a V3, procura e-mails que a V3 não consegue
 * transformar em contas únicas (alunos de personais diferentes com o mesmo e-mail, aluno com e-mail
 * de um personal etc.). Havendo conflito, aborta ANTES de a V3 começar: o banco fica na versão 2,
 * intacto, e a mensagem lista os registros. Nada é corrigido automaticamente — ver docs/MIGRACAO-V3.md.
 *
 * Spring Boot registra qualquer bean {@link Callback} no Flyway da aplicação.
 */
@Component
public class StudentEmailConflictGuard implements Callback {

    static final MigrationVersion GUARDED_VERSION = MigrationVersion.fromVersion("3");
    static final String CHECK_SQL = "db/checks/v3_student_email_conflicts.sql";
    private static final int MAX_LISTED = 50;

    public record Conflict(String type, String normalizedEmail, String table, long recordId,
                           Long personalId, String name, String originalEmail) {
        @Override
        public String toString() {
            return type + " | " + normalizedEmail + " | " + table + ".id=" + recordId
                    + (personalId != null ? " (personal " + personalId + ")" : "")
                    + " | " + name + " <" + originalEmail + ">";
        }
    }

    @Override
    public boolean supports(Event event, Context context) {
        if (event != Event.BEFORE_EACH_MIGRATE) {
            return false;
        }
        MigrationInfo info = context.getMigrationInfo();
        return info != null && GUARDED_VERSION.equals(info.getVersion());
    }

    @Override
    public boolean canHandleInTransaction(Event event, Context context) {
        return true;
    }

    @Override
    public void handle(Event event, Context context) {
        List<Conflict> conflicts;
        try {
            conflicts = findConflicts(context.getConnection());
        } catch (SQLException e) {
            throw new FlywayException("Falha ao verificar conflitos de e-mail antes da V3", e);
        }
        if (!conflicts.isEmpty()) {
            throw new FlywayException(message(conflicts));
        }
    }

    @Override
    public String getCallbackName() {
        return "v3-student-email-conflict-guard";
    }

    /** Executa a verificação na conexão (e schema) informados. Só funciona com o schema na versão 2. */
    public static List<Conflict> findConflicts(Connection connection) throws SQLException {
        List<Conflict> result = new ArrayList<>();
        try (Statement st = connection.createStatement(); ResultSet rs = st.executeQuery(loadSql())) {
            while (rs.next()) {
                long personal = rs.getLong("personal_id");
                result.add(new Conflict(
                        rs.getString("conflito"), rs.getString("email_normalizado"), rs.getString("tabela"),
                        rs.getLong("registro_id"), rs.wasNull() ? null : personal,
                        rs.getString("nome"), rs.getString("email_original")));
            }
        }
        return result;
    }

    private static String message(List<Conflict> conflicts) {
        StringBuilder sb = new StringBuilder()
                .append("V3 NÃO aplicada: ").append(conflicts.size())
                .append(" registro(s) com e-mail em conflito. O banco continua na versão 2, sem alterações.\n")
                .append("Corrija os dados (docs/MIGRACAO-V3.md) e suba a aplicação de novo.\n");
        conflicts.stream().limit(MAX_LISTED).forEach(c -> sb.append("  - ").append(c).append('\n'));
        if (conflicts.size() > MAX_LISTED) {
            sb.append("  ... e mais ").append(conflicts.size() - MAX_LISTED)
                    .append(". Lista completa: rode ").append(CHECK_SQL).append(" no banco.\n");
        }
        return sb.toString();
    }

    private static String loadSql() {
        try {
            return new ClassPathResource(CHECK_SQL).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
