import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;
import static com.tngtech.archunit.library.GeneralCodingRules.NO_CLASSES_SHOULD_ACCESS_STANDARD_STREAMS;
import static com.tngtech.archunit.library.GeneralCodingRules.NO_CLASSES_SHOULD_THROW_GENERIC_EXCEPTIONS;
import static com.tngtech.archunit.library.GeneralCodingRules.NO_CLASSES_SHOULD_USE_FIELD_INJECTION;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

/**
 * Harness Arquitectónico Ejecutable (ArchUnit + JUnit 5).
 * Copia esta clase en `src/test/java/<tu-paquete>/architecture/` y ajusta el paquete base.
 * Falla `mvn test` automáticamente si un agente viola Clean Architecture o SOLID.
 */
@AnalyzeClasses(packages = "com.example", importOptions = ImportOption.DoNotIncludeTests.class)
public class CleanArchitectureArchTest {

    @ArchTest
    static final ArchRule cleanArchitectureLayersAreRespected = layeredArchitecture()
            .consideringOnlyDependenciesInLayers()
            .layer("Domain").definedBy("..domain..")
            .layer("Application").definedBy("..application..")
            .layer("Infrastructure").definedBy("..infrastructure..")
            .whereLayer("Domain").mayNotAccessAnyLayer()
            .whereLayer("Application").mayOnlyAccessLayers("Domain")
            .whereLayer("Infrastructure").mayOnlyAccessLayers("Application", "Domain");

    @ArchTest
    static final ArchRule domainMustBeFrameworkAgnostic = noClasses()
            .that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "org.springframework..",
                    "jakarta.persistence..",
                    "javax.persistence..",
                    "org.hibernate..",
                    "com.fasterxml.jackson.."
            )
            .because("Clean Architecture: el dominio debe ser Java puro sin acoplamiento a frameworks ni JPA.");

    @ArchTest
    static final ArchRule controllersMustNotAccessRepositoriesDirectly = noClasses()
            .that().haveSimpleNameEndingWith("Controller")
            .should().dependOnClassesThat().haveSimpleNameEndingWith("Repository")
            .because("DIP / Clean Architecture: los controladores deben delegar en casos de uso (application), nunca en repositorios.");

    @ArchTest
    static final ArchRule noFieldInjection = NO_CLASSES_SHOULD_USE_FIELD_INJECTION
            .because("SOLID (DIP + testabilidad): usa inyección por constructor exclusivamente.");

    @ArchTest
    static final ArchRule noStandardStreams = NO_CLASSES_SHOULD_ACCESS_STANDARD_STREAMS
            .because("Usa SLF4J/Logger en lugar de System.out / System.err.");

    @ArchTest
    static final ArchRule noGenericExceptions = NO_CLASSES_SHOULD_THROW_GENERIC_EXCEPTIONS
            .because("Lanza excepciones de dominio o específicas, nunca RuntimeException/Exception genéricas.");

    @ArchTest
    static final ArchRule noCyclicDependencies = slices()
            .matching("com.example.(*)..")
            .should().beFreeOfCycles()
            .because("Clean Architecture: cero ciclos entre módulos/paquetes.");

    @ArchTest
    static final ArchRule servicesShouldBePackageOrConstructorInjected = noFields()
            .that().areDeclaredInClassesThat().haveSimpleNameEndingWith("Service")
            .should().beAnnotatedWith("org.springframework.beans.factory.annotation.Autowired")
            .because("Usa inyección por constructor en servicios.");
}
