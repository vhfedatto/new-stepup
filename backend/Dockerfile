# Backend StepUp (Spring Boot 3.5 / Java 21). Build reproduzível em duas etapas; a imagem final só tem o JRE e o jar.
# Testes NÃO rodam aqui (precisam de Docker/Testcontainers): rode "./mvnw test" fora do build.

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
# Dependências em camada própria: mudar só o código não baixa tudo de novo.
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -q -DskipTests package && cp target/backend-stepup-*.jar /app.jar

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S stepup && adduser -S stepup -G stepup
WORKDIR /app
COPY --from=build /app.jar /app/app.jar
USER stepup
EXPOSE 8080
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75"
# Flyway roda na subida (migrations pendentes são aplicadas antes de a API responder).
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
