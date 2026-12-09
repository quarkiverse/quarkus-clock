# Quarkus Clock

[![Version](https://img.shields.io/maven-central/v/io.quarkiverse.clock/quarkus-clock?logo=apache-maven&style=flat-square)](https://central.sonatype.com/artifact/io.quarkiverse.clock/quarkus-clock-parent)
[![Docs](https://img.shields.io/badge/docs-quarkiverse-blue?style=flat-square)](https://docs.quarkiverse.io/quarkus-clock/dev/)
[![Build](https://github.com/quarkiverse/quarkus-clock/actions/workflows/build.yml/badge.svg)](https://github.com/quarkiverse/quarkus-clock/actions/workflows/build.yml)

Injectable `java.time.Clock` for Quarkus applications: the system clock by default, a system clock in a chosen time-zone, a system clock shifted by an offset or advancing in whole ticks, a fixed instant for deterministic tests, or an adjustable clock you can move in tests and development.

## Installation

Maven:

```xml
<dependency>
    <groupId>io.quarkiverse.clock</groupId>
    <artifactId>quarkus-clock</artifactId>
    <version>${quarkus-clock.version}</version>
</dependency>
```

Gradle:

```groovy
implementation("io.quarkiverse.clock:quarkus-clock:${quarkusClockVersion}")
```

## Documentation

The user guide is published at <https://docs.quarkiverse.io/quarkus-clock/dev/>.
Its sources are the Antora pages in the `docs/` directory.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the build, code style, and pull request workflow.

- Report bugs and request features in [GitHub Issues](https://github.com/quarkiverse/quarkus-clock/issues).
- Report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
- This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
