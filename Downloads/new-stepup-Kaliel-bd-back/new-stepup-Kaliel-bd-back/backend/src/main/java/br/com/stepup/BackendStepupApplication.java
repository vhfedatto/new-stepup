package br.com.stepup;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Ponto de entrada. Fica na raiz do pacote br.com.stepup para o Spring
 * encontrar tudo que está abaixo (student/, common/, e os próximos domínios).
 */
@SpringBootApplication
public class BackendStepupApplication {

    public static void main(String[] args) {
        SpringApplication.run(BackendStepupApplication.class, args);
    }
}
