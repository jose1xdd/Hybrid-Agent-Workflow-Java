---
name: api-and-handoff-standards
description: >-
  Estándares de diseño REST (OpenAPI 3.1, Richardson Nivel 2, idempotencia) y Design by Contract
  (Gherkin Given/When/Then) para contratos claros entre el Orquestador y los subagentes.
---

# Estándares de APIs REST (OpenAPI 3.1) & Contratos de Delegación

## 1. Diseño de APIs REST (Richardson Nivel 2 + OpenAPI 3.1)
* **Recursos y verbos HTTP:** Sustantivos en plural en kebab-case (`/api/v1/orders/{orderId}`). Usa `GET` (seguro/idempotente), `POST` (creación → `201 Created` + `Location`), `PUT` (reemplazo idempotente), `PATCH` (actualización parcial), `DELETE` (`204 No Content`).
* **Códigos de estado semánticos:** `200`, `201`, `204`, `400` (validación), `401` (no autenticado), `403` (sin permiso), `404` (no encontrado), `409` (conflicto/duplicado/optimistic lock), `422` (regla de negocio), `500` (error interno con RFC 9457).
* **Idempotencia:** En operaciones financieras o de creación críticas (`POST`), soporta cabecera `Idempotency-Key` persistida con constraint `UNIQUE`.
* **Paginación y versionado:** Nunca devuelvas tablas completas sin paginar (`page`, `size`, `sort` con límites máximos).

## 2. Design by Contract + Gherkin para Delegación entre Agentes
Cuando el Orquestador (AGY o `local-planner`) delega una tarea a un subagente, debe incluir:
1. **Capa y Alcance:** Qué capa (`domain`, `application`, `infrastructure`, `db/migration`, `src/test`) y qué archivos exactos tocar.
2. **Precondiciones / Contratos:** Firmas de puertos, `record` DTOs, nombres de tablas/columnas o endpoints esperados.
3. **Criterios de Aceptación (Given / When / Then):**
   * *Given* estado inicial → *When* acción → *Then* resultado verificable (incluyendo al menos 1 caso de error).
4. **Restricciones explícitas:** Qué archivos/capas NO modificar y qué comando de verificación correr (`mvn test-compile`, `mvn test`, `run_java_harness`).
