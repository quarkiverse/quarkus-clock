package io.quarkiverse.clock.test;

import static io.quarkiverse.clock.Clocks.useClock;
import static io.quarkiverse.clock.Clocks.withClock;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import io.quarkiverse.clock.AdjustableClock;
import io.quarkiverse.clock.Clocks.ClockScope;
import io.quarkus.arc.ClientProxy;
import io.quarkus.test.QuarkusExtensionTest;

public class ClocksTest {

    private static final Instant CONFIGURED = Instant.parse("2000-01-01T00:00:00Z");
    private static final Instant REPLACED = Instant.parse("2030-06-15T12:00:00Z");
    private static final Instant NESTED = Instant.parse("2040-01-01T00:00:00Z");

    @RegisterExtension
    static final QuarkusExtensionTest unitTest = new QuarkusExtensionTest()
            .setArchiveProducer(() -> ShrinkWrap.create(JavaArchive.class).addClass(TimeService.class))
            .overrideConfigKey("quarkus.clock.type", "adjustable");

    @Inject
    Clock clock;

    @Inject
    TimeService service;

    @ApplicationScoped
    public static class TimeService {

        @Inject
        Clock clock;

        public Instant now() {
            return clock.instant();
        }
    }

    private AdjustableClock adjustable() {
        return (AdjustableClock) ClientProxy.unwrap(clock);
    }

    @Test
    public void testWithClockReplacesAndRestoresClock() {
        AdjustableClock original = adjustable();
        original.travelTo(CONFIGURED);

        withClock(Clock.fixed(REPLACED, ZoneOffset.UTC), () -> {
            Assertions.assertEquals(REPLACED, clock.instant());
            Assertions.assertEquals(REPLACED, service.now());
        });

        Assertions.assertSame(original, adjustable());
        Assertions.assertEquals(CONFIGURED, service.now());
    }

    @Test
    public void testWithClockReturnsResult() {
        Instant result = withClock(Clock.fixed(REPLACED, ZoneOffset.UTC), () -> service.now());

        Assertions.assertEquals(REPLACED, result);
        Assertions.assertNotEquals(REPLACED, service.now());
    }

    @Test
    public void testWithClockRestoresClockWhenBlockThrows() {
        AdjustableClock original = adjustable();

        Assertions.assertThrows(IllegalStateException.class, () -> withClock(Clock.fixed(REPLACED, ZoneOffset.UTC), () -> {
            throw new IllegalStateException("boom");
        }));

        Assertions.assertSame(original, adjustable());
    }

    @Test
    public void testNestedWithClockRestoresEachLevel() {
        AdjustableClock original = adjustable();

        withClock(Clock.fixed(REPLACED, ZoneOffset.UTC), () -> {
            withClock(Clock.fixed(NESTED, ZoneOffset.UTC), () -> Assertions.assertEquals(NESTED, service.now()));
            Assertions.assertEquals(REPLACED, service.now());
        });

        Assertions.assertSame(original, adjustable());
    }

    @Test
    public void testReplacementKeepsItsState() {
        AdjustableClock replacement = new AdjustableClock(REPLACED, ZoneOffset.UTC);

        withClock(replacement, () -> {
            adjustable().forward(Duration.ofHours(1));
            Assertions.assertEquals(REPLACED.plus(Duration.ofHours(1)), service.now());
        });

        Assertions.assertEquals(REPLACED.plus(Duration.ofHours(1)), replacement.instant());
    }

    @Test
    public void testUseClockScopeRestoresOnClose() {
        AdjustableClock original = adjustable();

        ClockScope scope = useClock(Clock.fixed(REPLACED, ZoneOffset.UTC));
        Assertions.assertEquals(REPLACED, service.now());
        scope.close();
        scope.close();

        Assertions.assertSame(original, adjustable());
    }
}
