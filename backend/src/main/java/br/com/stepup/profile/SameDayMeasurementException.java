package br.com.stepup.profile;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.profile.dto.MeasurementResponse;

import java.util.List;

/**
 * 409 com código SAME_DAY_MEASUREMENT: já existe observação válida do mesmo tipo no mesmo dia.
 * Leva as observações existentes para o cliente oferecer "corrigir" sem outra consulta.
 */
public class SameDayMeasurementException extends ConflictException {

    public static final String CODE = "SAME_DAY_MEASUREMENT";

    private final List<MeasurementResponse> existing;

    public SameDayMeasurementException(List<MeasurementResponse> existing) {
        super("Já existe uma medida do mesmo tipo registrada neste dia. Corrija a medida existente ou confirme que é uma nova medição.");
        this.existing = existing;
    }

    public List<MeasurementResponse> getExisting() {
        return existing;
    }
}
