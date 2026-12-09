package io.quarkiverse.clock;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import io.quarkus.arc.Arc;
import io.quarkus.arc.ClientProxy;
import io.quarkus.arc.InstanceHandle;

@ApplicationScoped
public class ClockProducer {

    private final ClockType type;
    private final Optional<String> fixedInstant;
    private final Optional<String> timeZone;
    private final Optional<Duration> offset;
    private final Optional<Duration> tick;

    /**
     * The clock that replaces the configured one, set by {@link Clocks}. {@code null} until the first replacement.
     */
    private volatile Clock replacement;

    ClockProducer(
            @ConfigProperty(name = "quarkus.clock.type", defaultValue = "system") ClockType type,
            @ConfigProperty(name = "quarkus.clock.fixed-instant") Optional<String> fixedInstant,
            @ConfigProperty(name = "quarkus.clock.time-zone") Optional<String> timeZone,
            @ConfigProperty(name = "quarkus.clock.offset") Optional<Duration> offset,
            @ConfigProperty(name = "quarkus.clock.tick") Optional<Duration> tick) {
        this.type = type;
        this.fixedInstant = fixedInstant;
        this.timeZone = timeZone;
        this.offset = offset;
        this.tick = tick;
    }

    @Produces
    @ApplicationScoped
    public Clock clock() {
        Clock current = replacement;
        return current != null ? current : configuredClock();
    }

    private Clock configuredClock() {
        return switch (type) {
            case FIXED -> Clock.fixed(
                    Instant.parse(fixedInstant
                            .orElseThrow(() -> new IllegalStateException(
                                    "quarkus.clock.fixed-instant must be set when quarkus.clock.type=fixed"))),
                    ZoneOffset.UTC);
            case ADJUSTABLE -> new AdjustableClock();
            case ZONED -> timeZone.map(ZoneId::of).map(Clock::system).orElseGet(Clock::systemDefaultZone);
            case OFFSET -> Clock.offset(baseClock(), offset
                    .orElseThrow(() -> new IllegalStateException(
                            "quarkus.clock.offset must be set when quarkus.clock.type=offset")));
            case TICK -> Clock.tick(baseClock(), tick
                    .filter(d -> !d.isNegative() && !d.isZero())
                    .orElseThrow(() -> new IllegalStateException(
                            "quarkus.clock.tick must be set to a positive duration when quarkus.clock.type=tick")));
            case SYSTEM -> Clock.systemUTC();
        };
    }

    private Clock baseClock() {
        return timeZone.map(ZoneId::of).map(Clock::system).orElseGet(Clock::systemUTC);
    }

    /**
     * Makes {@code clock} the instance behind the injected {@code Clock} bean.
     *
     * @return the instance that was behind the bean before the call
     */
    synchronized Clock replace(Clock clock) {
        InstanceHandle<Clock> handle = Arc.container().instance(Clock.class);
        Clock previous = ClientProxy.unwrap(handle.get());
        replacement = clock;
        // The next call through the client proxy creates the bean again, and clock() returns the replacement.
        Arc.container().getActiveContext(ApplicationScoped.class).destroy(handle.getBean());
        return previous;
    }
}
