---
name: java-architecture-clean-hexagonal
description: >-
  Guía de estándares de Clean Architecture, Arquitectura Hexagonal (Ports & Adapters),
  DDD táctico ligero y RFC 9457 (Problem Details) para proyectos Java 21 / Spring Boot.
  Cargar al diseñar o implementar capas, puertos, adaptadores, modelos de dominio o APIs.
---

# Clean Architecture, Hexagonal (Ports & Adapters) & Tactical DDD (Java 21)

## 1. Regla de Dependencia (Clean Architecture — Robert C. Martin)
Las dependencias apuntan **siempre hacia adentro** (`infrastructure` → `application` → `domain`):

```text
src/main/java/<base>/
├── domain/                  # Java 21 PURO (0 imports de Spring, JPA, Hibernate, Jackson)
│   ├── model/               # Entities, Aggregates, Value Objects (record)
│   ├── exception/           # Excepciones de dominio (ej. InsufficientBalanceException)
│   └── port/
│       ├── in/              # Driving / Primary Ports (interfaces de Casos de Uso)
│       └── out/             # Driven / Secondary Ports (interfaces de Repositorio / Clientes)
├── application/             # Casos de uso (orquestan dominio usando puertos)
│   ├── usecase/             # Implementaciones de port/in (ej. CreateOrderUseCaseImpl)
│   └── dto/                 # Commands / Queries / Responses inmutables (record)
└── infrastructure/          # Adaptadores y detalles de framework
    ├── adapter/in/web/      # @RestController, Request/Response JSON, @RestControllerAdvice
    ├── adapter/out/persistence/  # @Entity JPA, SpringDataRepository, RepositoryAdapter, Mapper
    └── config/              # @Configuration (wiring de beans / puertos)
```

## 2. Arquitectura Hexagonal (Alistair Cockburn)
* **Puertos de Entrada (Driving / Primary):** Definen qué puede hacer la aplicación (ej. `CreateOrderUseCase`). Los controladores REST o consumidores de colas invocan **únicamente** estos puertos.
* **Puertos de Salida (Driven / Secondary):** Definen qué necesita la aplicación del mundo exterior (ej. `OrderRepositoryPort`, `PaymentGatewayPort`). La infraestructura los implementa.
* **Prohibición estricta:** Ningún `@RestController` puede inyectar un `Repository` directamente; ningún servicio de `application` puede acoplarse a `HttpServletRequest` ni a `@Entity` JPA.

## 3. DDD Táctico Ligero (Eric Evans)
* **Value Objects:** Inmutables con Java `record`, auto-validados en constructor compacto (ej. `Money`, `Email`, `OrderId`).
* **Entities & Aggregates:** Protegen sus invariantes con métodos de negocio explícitos (`order.cancel()`), evitando modelos anémicos con *setters* públicos indiscriminados.
* **Mappers explícitos:** Traduce entre `Domain Model` ↔ `JPA Entity` y `Domain/Application DTO` ↔ `Web Request/Response`.

## 4. Errores HTTP Estándar (RFC 9457 — Problem Details)
* Centraliza el mapeo de excepciones de dominio en `@RestControllerAdvice` devolviendo `ProblemDetail` (`type`, `title`, `status`, `detail`, `instance`) sin filtrar *stack traces* ni detalles internos de BD.
