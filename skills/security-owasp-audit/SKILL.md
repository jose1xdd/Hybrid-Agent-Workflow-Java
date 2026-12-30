---
name: security-owasp-audit
description: >-
  Estándares de auditoría de seguridad OWASP Top 10, OWASP ASVS Nivel 2, CWE Top 25
  y SEI CERT Oracle Coding Standard for Java. Cargar al auditar código, SQL o APIs.
---

# Auditoría de Seguridad Java/SQL (OWASP Top 10, ASVS L2, CWE & CERT Java)

## 1. Controles Críticos (OWASP Top 10 + CWE Top 25)
* **Inyección (CWE-89 / SQLi):** Toda consulta SQL/JPQL debe usar parámetros enlazados (`PreparedStatement`, `:param`, `?1`). Prohibida cualquier concatenación de strings con entrada del usuario.
* **Control de Acceso Roto (OWASP A01 / IDOR):** Verifica que los endpoints validen autenticación y propiedad del recurso (no confiar solo en el ID recibido en la URL/body).
* **Exposición de Secretos (CWE-798 / CWE-532):**
  * Prohibido hardcodear contraseñas, API keys, JWT secrets o tokens en código o `application.yml`.
  * Prohibido loguear contraseñas, tokens, tarjetas o PII (`log.info("pwd=" + ...)`).
* **Criptografía y Contraseñas (OWASP A02):** Nunca almacenes ni compares contraseñas en texto plano (`dbPass.equals(password)`). Usa `BCrypt`/`Argon2` (`PasswordEncoder`) y comparación en tiempo constante (`MessageDigest.isEqual`) para tokens/HMAC.
* **Validación de Entradas y Deserialización (CWE-20 / CWE-502):** Valida DTOs con Bean Validation (`@Valid`, `@NotBlank`, `@Positive`, `@Size`); prohíbe `ObjectInputStream` sobre datos no confiables y desactiva `enableDefaultTyping` en Jackson.

## 2. SEI CERT Oracle Coding Standard for Java
* **Recursos (`FIO`):** Cierre determinista con `try-with-resources` (JDBC `Connection`/`Statement`/`ResultSet`, `InputStream`, `Files.lines`).
* **Concurrencia (`CON` / `LCK`):** Evita *race conditions* en estado compartido, usa ordenamiento determinístico de locks para evitar *deadlocks*, libera siempre `Lock.unlock()` en `finally`.
* **Excepciones (`ERR`):** Nunca tragues excepciones (`catch (Exception e) {}`) ni filtres *stack traces* en respuestas HTTP (usa RFC 9457).

## 3. Protocolo de Reporte del Auditor
Clasifica cada hallazgo con:
`[CRÍTICO|ALTO|MEDIO|BAJO]` `[OWASP/CWE/CERT/SOLID/CLEAN_ARCH]` `archivo:línea` — Riesgo + remediación exacta.
* `RECHAZADO`: si existe ≥1 hallazgo `CRÍTICO` o `ALTO`.
* `APROBADO CON OBSERVACIONES`: solo `MEDIO`/`BAJO`.
* `APROBADO`: 0 hallazgos bloqueantes.
