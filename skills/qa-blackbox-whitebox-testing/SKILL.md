---
name: qa-blackbox-whitebox-testing
description: >-
  Estándares ISTQB e ISO/IEC/IEEE 29119 para pruebas de Caja Negra y Caja Blanca en Java 21
  (JUnit 5, Mockito, AssertJ, Testcontainers y ArchUnit). Cargar al diseñar o auditar suites de tests.
---

# QA & Testing Basado en Estándares (ISTQB & ISO/IEC/IEEE 29119)

## 1. Técnicas Formales de Caja Negra (Black-Box — ISTQB)
Diseña casos a partir de la especificación sin depender de la implementación interna:
* **Partición de Equivalencia (EP):** Agrupa entradas válidas e inválidas y prueba al menos un representante por partición.
* **Análisis de Valores Límite (BVA):** Prueba estrictamente los bordes: `min - 1`, `min`, `min + 1`, `max - 1`, `max`, `max + 1`, `0`, negativos, cadenas vacías/blancas y `null`.
* **Tablas de Decisión:** Para reglas de negocio combinadas (ej. cliente VIP + cupón expirado + monto mínimo), cubre cada combinación relevante de condiciones y acciones esperadas.
* **Transición de Estados:** Para flujos con ciclo de vida (ej. `PENDING → PAID → SHIPPED → CANCELLED`), prueba tanto transiciones válidas como **transiciones prohibidas** (ej. cancelar un pedido ya entregado).

## 2. Técnicas Formales de Caja Blanca (White-Box — ISTQB)
Diseña casos inspeccionando la estructura interna del código:
* **Cobertura de Sentencias y Ramas (Branch Coverage):** Cada `if/else`, `switch`, operador ternario y bloque `catch` debe ejecutarse en ambas direcciones (`true`/`false`).
* **Cobertura de Condiciones:** En expresiones compuestas (`A && B`, `A || B`), prueba combinaciones que hagan fallar cada condición de forma independiente.
* **Concurrencia e Idempotencia:** Cuando existan locks, saldos o claves de idempotencia, incluye pruebas multihilo (`ExecutorService` + `CountDownLatch`) verificando ausencia de *race conditions* y *deadlocks*.

## 3. Pirámide de Pruebas & Principios FIRST / AAA (Java 21)
* **Base (Unit — 70%):** JUnit 5 + AssertJ + Mockito. Mockea **solo** puertos/dependencias externas; **nunca** mockees Value Objects ni `record` DTOs.
* **Medio (Integration — 20%):** Spring Boot Test + **Testcontainers** (PostgreSQL real) para repositorios, migraciones Flyway y controladores (`MockMvc`).
* **Arquitectura Ejecutable (ArchUnit):** Incluye `CleanArchitectureArchTest` para garantizar que `mvn test` falle ante violaciones de capas o SOLID.
* **FIRST:** *Fast, Independent, Repeatable, Self-Validating, Timely*.
* **Estructura AAA:** Secciones claras *Arrange / Act / Assert* y nombres descriptivos (`shouldRejectTransferWhenBalanceIsInsufficient`) con `@ParameterizedTest` (`@CsvSource`/`@MethodSource`) para BVA y particiones.
