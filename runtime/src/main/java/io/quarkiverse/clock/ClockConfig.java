package io.quarkiverse.clock;

import java.time.Duration;
import java.util.Optional;

import io.quarkus.runtime.annotations.ConfigRoot;
import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithDefault;

@ConfigMapping(prefix = "quarkus.clock")
@ConfigRoot
public interface ClockConfig {

    /**
     * The clock implementation to use.
     * Supported values: {@code system}, {@code zoned}, {@code offset}, {@code tick}, {@code fixed}, {@code adjustable}.
     */
    @WithDefault("system")
    ClockType type();

    /**
     * The fixed instant to use when {@code quarkus.clock.type=fixed}.
     * Must be a valid ISO-8601 instant string, e.g. {@code 2000-01-01T00:00:00Z}.
     */
    Optional<String> fixedInstant();

    /**
     * The time-zone to use when {@code quarkus.clock.type} is {@code zoned}, {@code offset} or {@code tick}.
     * Must be a valid {@code ZoneId}, e.g. {@code Asia/Tokyo} or {@code +09:00}.
     * If not set, the {@code zoned} clock uses the JVM default time-zone ({@code ZoneId.systemDefault()}),
     * and the {@code offset} and {@code tick} clocks use UTC.
     */
    Optional<String> timeZone();

    /**
     * The duration added to the system clock when {@code quarkus.clock.type=offset}, e.g. {@code PT5M} or {@code -PT1H}.
     * Required for the {@code offset} type. The clock is {@code Clock.offset(base, offset)}, where {@code base} is the
     * system clock in {@code quarkus.clock.time-zone} (UTC by default).
     */
    Optional<Duration> offset();

    /**
     * The tick duration when {@code quarkus.clock.type=tick}, e.g. {@code PT1S} or {@code PT1M}.
     * The clock rounds the system time down to a whole multiple of this duration since the epoch.
     * Required for the {@code tick} type and must be positive. The clock is {@code Clock.tick(base, tick)}, where
     * {@code base} is the system clock in {@code quarkus.clock.time-zone} (UTC by default).
     */
    Optional<Duration> tick();
}
