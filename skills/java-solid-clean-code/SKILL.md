---
name: java-solid-clean-code
description: >-
  Estándares de SOLID (S/O/L/I/D), Effective Java, Google Java Style, ISO/IEC 25010
  e idioms de Java 21 LTS para escribir y revisar código limpio, mantenible y testeable.
---

# SOLID, Clean Code & Effective Java 21 (ISO/IEC 25010)

## 1. Principios SOLID Aplicados a Java 21
* **S — Single Responsibility (SRP):** Una clase = una razón de cambio. Separa validación de entrada, reglas de negocio, mapeo y persistencia. Evita clases "Dios" (>300 líneas) o métodos largos (>30–40 líneas).
* **O — Open/Closed (OCP):** Extiende comportamientos mediante polimorfismo/estrategias (`sealed interface` + implementaciones) en lugar de cadenas crecientes de `if/else` o `switch` por tipo.
* **L — Liskov Substitution (LSP):** Los subtipos respetan las precondiciones/postcondiciones del contrato base; nunca lances `UnsupportedOperationException` inesperada ni debilites invariantes.
* **I — Interface Segregation (ISP):** Prefiere puertos pequeños y específicos (ej. `OrderReader`, `OrderWriter`) frente a interfaces monolíticas con 15 métodos.
* **D — Dependency Inversion (DIP):** Depende de abstracciones inyectadas **exclusivamente por constructor** (`private final`). `@Autowired` en campos está prohibido.

## 2. Effective Java (Joshua Bloch) & Idioms Java 21 LTS
* **Inmutabilidad por defecto:** Usa `record` para DTOs y Value Objects; devuelve colecciones inmodificables (`List.copyOf`, `Map.copyOf`, `Collections.unmodifiable*`).
* **Sin `null` innecesarios:** Valida argumentos en bordes (`Objects.requireNonNull`), retorna `Optional<T>` en búsquedas (nunca `Optional` como campo o parámetro), devuelve colecciones vacías (`List.of()`) en lugar de `null`.
* **Comparaciones seguras:** Siempre `.equals()` o `Objects.equals()` para `String` y objetos; usa `BigDecimal.compareTo(...) == 0` para valores monetarios (nunca `double`/`float` para dinero).
* **Gestión de recursos:** Usa `try-with-resources` en todo `AutoCloseable` (JDBC, streams, archivos).
* **Logging profesional:** Usa SLF4J parametrizado (`log.info("Order {} created", id)`). Prohibido `System.out.println` y `e.printStackTrace()`.

## 3. Calidad Estructural (ISO/IEC 25010 + KISS / YAGNI / DRY)
* **Complejidad ciclomática baja:** Usa *guard clauses* (retornos tempranos) para evitar anidamiento profundo (>3 niveles).
* **YAGNI / KISS:** No introduzcas abstracciones especulativas sin requerimiento actual; elimina código muerto y duplicación no trivial.
* **Excepciones específicas:** Nunca captures `Exception` o `Throwable` para silenciar errores; preserva siempre la causa raíz (`throw new DomainException("msg", e)`).
