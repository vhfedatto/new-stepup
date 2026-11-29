package br.com.stepup.common.exception;

/**
 * 409 com um {@code code} estável para o cliente decidir o que fazer (v0.1.1), no mesmo formato do ApiError
 * + "code". Ex.: ANAMNESIS_VERSION_CONFLICT (outro aparelho salvou antes: recarregar e continuar).
 */
public class CodedConflictException extends ConflictException {

    private final String code;

    public CodedConflictException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
