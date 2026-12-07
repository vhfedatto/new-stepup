package br.com.stepup.export;

import br.com.stepup.common.security.CurrentUserProvider;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.Map;

/**
 * POST /me/export — exportação dos dados do titular (aluno). POST + senha atual: confirma a identidade e evita
 * que um link/GET em cache gere o arquivo. Resposta: JSON com Content-Disposition para download.
 */
@RestController
@RequestMapping("/me/export")
public class ExportController {

    public record ExportRequest(@NotBlank(message = "Informe sua senha") @Size(max = 200) String password) {
    }

    private final ExportService service;
    private final CurrentUserProvider currentUser;

    public ExportController(ExportService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> export(@Valid @RequestBody ExportRequest request) {
        Map<String, Object> body = service.export(currentUser.getCurrentUser().id(), request.password());
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"stepup-export-" + LocalDate.now() + ".json\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(body);
    }
}
