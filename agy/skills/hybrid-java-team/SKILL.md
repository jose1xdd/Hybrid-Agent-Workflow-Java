---
name: hybrid-java-team
description: >-
  Orquesta el equipo híbrido de desarrollo en Java ahorrando tokens de nube: AGY
  planifica y coordina en la nube, mientras delega implementación Java, diseño
  de BD/SQL, pruebas QA y auditoría/revisión a 4 subagentes locales en OpenCode
  (GPU RX 9060 XT) a través del servidor MCP `opencode-subagents`.
---

# Equipo Híbrido de Desarrollo Java (AGY Planner + Subagentes Locales vía MCP)

Usa esta skill para tareas de desarrollo, refactorización, base de datos, testing y auditoría en proyectos Java, delegando el trabajo intensivo en tokens a los subagentes locales ejecutados en la GPU del usuario (`opencode-subagents` MCP) a costo `$0`.

## División de Responsabilidades

1. **AGY (Nube — Planner / Orquestador):**
   * Analiza el requerimiento del usuario, define la arquitectura, contratos (interfaces, endpoints, tablas) y planifica el orden de trabajo.
   * **No** leas decenas de archivos ni escribas boilerplate/tests mecánicos directamente si un subagente local puede hacerlo.
   * Revisa los resúmenes compactos que devuelven los subagentes y toma decisiones finales.

2. **Subagentes Locales (MCP `opencode-subagents` — GPU RX 9060 XT, costo `$0`):**
   * `delegate_db_expert`: Diseño relacional, migraciones Flyway/Liquibase, índices, consultas SQL, detección de N+1 en JPA/Hibernate.
   * `delegate_java_coder`: Implementación y refactorización en Java 21 / Spring Boot / Maven / Gradle (servicios, controladores, DTOs, mappers, repositorios).
   * `delegate_qa`: Creación y ejecución de tests unitarios y de integración (JUnit 5, Mockito, AssertJ, Testcontainers, ArchUnit, `mvn test` / `gradle test`).
   * `delegate_auditor`: Auditoría y revisión en modo **solo lectura** (Clean Architecture, SOLID, OWASP Top 10, concurrencia, diffs).
   * `run_java_harness`: Gate determinista a `$0` tokens (`audit` | `compile` | `test`) que valida Clean Architecture (`domain/` libre de Spring/JPA), SOLID (sin `@Autowired` en campos), OWASP y compilación/tests Maven.

## Skills Estándar Compartidas (Retrocompatibles AGY + OpenCode)
Tanto AGY como los subagentes de OpenCode disponen bajo demanda de:
* `java-architecture-clean-hexagonal` (Clean Architecture, Hexagonal Ports & Adapters, DDD táctico, RFC 9457)
* `java-solid-clean-code` (SOLID, Effective Java 21, ISO/IEC 25010)
* `relational-db-normalization-sql` (1FN–3FN/BCNF, ACID, Expand & Contract, índices ESR, JPA N+1)
* `qa-blackbox-whitebox-testing` (ISTQB Caja Negra/Caja Blanca, ISO 29119, FIRST/AAA, ArchUnit)
* `security-owasp-audit` (OWASP Top 10, ASVS L2, CWE Top 25, SEI CERT Java)
* `api-and-handoff-standards` (OpenAPI 3.1, REST Nivel 2, Design by Contract + Gherkin)

## Flujo Estándar de Ejecución

1. **Planificación (AGY):** Define capas Clean Architecture (`domain` / `application` / `infrastructure`), contratos y criterios de aceptación.
2. **Base de datos (`delegate_db_expert`):** Si el cambio toca esquema o queries, delega primero las migraciones zero-downtime y entidades JPA en `infrastructure/persistence/`.
3. **Implementación (`delegate_java_coder`):** Pasa el contrato exacto y los archivos relevantes (`files`) para implementar la funcionalidad.
4. **Gate Determinista (`run_java_harness` con `mode: "compile"`):** Valida automáticamente Clean Architecture, SOLID, OWASP y `mvn test-compile` a costo `$0`.
5. **Calidad (`delegate_qa`):** Delega la creación de tests unitarios/integración/ArchUnit en `src/test/**` y la ejecución de `mvn test`.
6. **Auditoría (`delegate_auditor`):** Delega una revisión estricta de solo lectura sobre los cambios antes de entregar al usuario.
7. **Cierre (AGY):** Sintetiza el resultado final para el usuario.

## Reglas Operativas (VRAM 16 GB y Seguridad)

* **Ejecución secuencial en GPU (1 subagente activo a la vez):** el MCP encola automáticamente llamadas adicionales (`OPENCODE_MAX_CONCURRENT=1`) para mantener `gpt-oss:20b` al 100% en los 16 GB de VRAM con 32K de contexto.
* **Cero colisiones de escritura:** Nunca invoques `delegate_java_coder` y `delegate_qa` (o `delegate_db_expert`) modificando los mismos archivos al mismo tiempo. Sí puedes correr `delegate_auditor` (solo lectura) en paralelo con otras lecturas.
* **Contexto acotado:** Pasa siempre `cwd` (ruta absoluta del repo) y, cuando sea posible, la lista exacta de `files` relevantes.
* **Regla de escalado (máx. 2 intentos):** Si un subagente local falla 2 veces seguidas en compilar o pasar un test, deja de reintentar localmente y resuelve el bloqueo tú (AGY en la nube) con el error compacto.
