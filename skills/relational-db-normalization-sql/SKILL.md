---
name: relational-db-normalization-sql
description: >-
  Estándares de diseño de bases de datos relacionales (1FN, 2FN, 3FN, BCNF), propiedades ACID,
  aislamiento ANSI SQL, migraciones zero-downtime (Expand & Contract), índices PostgreSQL y JPA N+1.
---

# Bases de Datos Relacionales, Normalización (1FN–BCNF) & SQL/JPA

## 1. Normalización Relacional (Teoría de Codd)
Aplica por defecto hasta **3FN / BCNF** antes de evaluar cualquier desnormalización:
* **1FN (Primera Forma Normal):** Valores atómicos en cada columna, sin grupos repetitivos ni listas separadas por comas; clave primaria definida.
* **2FN (Segunda Forma Normal):** Cumple 1FN y cada atributo no clave depende de la **clave primaria completa** (sin dependencias parciales en PK compuestas).
* **3FN (Tercera Forma Normal):** Cumple 2FN y **cero dependencias transitivas** entre atributos no clave (si `A → B → C`, separa `B → C` en su propia tabla).
* **BCNF (Boyce-Codd):** Todo determinante funcional es una superclave.
* **Desnormalización controlada:** Solo justificada para *read-models*/reporting con métricas de latencia medidas y estrategia explícita de sincronización.

## 2. Integridad, ACID y Aislamiento ANSI SQL
* **Constraints en BD (no solo en Java):** Define `PRIMARY KEY`, `FOREIGN KEY` (con `ON DELETE` explícito), `NOT NULL`, `UNIQUE` y `CHECK` (ej. `CHECK (amount > 0)`). Usa `NUMERIC(19,4)` para dinero y `TIMESTAMPTZ` para fechas.
* **Concurrencia y Aislamiento:**
  * `READ COMMITTED` por defecto en PostgreSQL; usa **Optimistic Locking (`@Version`)** para evitar *lost updates* en entidades concurrentes o `SELECT ... FOR UPDATE` para saldos/inventario críticos.
  * Mantén transacciones (`@Transactional`) **cortas**: nunca hagas llamadas HTTP externas dentro de una transacción abierta.

## 3. Migraciones Zero-Downtime (Patrón Expand & Contract)
* Convención Flyway: `V<secuencia_o_timestamp>__<descripcion_snake_case>.sql` (inmutables una vez aplicadas).
* **Seguro en producción:**
  * `CREATE INDEX CONCURRENTLY IF NOT EXISTS ...` en PostgreSQL (evita bloquear escrituras).
  * Para columnas nuevas en tablas grandes: agrégalas `NULL` o con `DEFAULT` constante; nunca `NOT NULL` sin `DEFAULT`.
  * Cambios destructivos (`DROP COLUMN`/`RENAME`) se dividen en 2 despliegues (*Expand → Migrate → Contract*).

## 4. Optimización de Índices y JPA/Hibernate
* **Índices compuestos (Regla ESR / Igualdad → Rango → Orden):** Columnas filtradas con `=` primero, luego rangos (`>`, `<`, `BETWEEN`) y al final `ORDER BY` (ej. `(customer_id, status, created_at DESC)`). Verifica con `EXPLAIN (ANALYZE, BUFFERS)`.
* **JPA / Hibernate:** `FetchType.LAZY` en todas las relaciones; corrige **N+1** con `@EntityGraph`, `JOIN FETCH` o proyecciones DTO; usa `readOnly = true` en consultas de solo lectura.
* **Aislamiento Clean Architecture:** `@Entity` y repositorios Spring Data viven estrictamente en `infrastructure/adapter/out/persistence/`.
