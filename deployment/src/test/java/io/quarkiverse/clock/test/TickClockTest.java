package io.quarkiverse.clock.test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import jakarta.inject.Inject;

import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import io.quarkus.test.QuarkusExtensionTest;

public class TickClockTest {

    @RegisterExtension
    static final QuarkusExtensionTest unitTest = new QuarkusExtensionTest()
            .setArchiveProducer(() -> ShrinkWrap.create(JavaArchive.class))
            .overrideConfigKey("quarkus.clock.type", "tick")
            .overrideConfigKey("quarkus.clock.tick", "PT1M");

    @Inject
    Clock clock;

    @Test
    public void testTickClockTruncatesToWholeTicks() {
        Instant before = Instant.now();
        Instant instant = clock.instant();

        Assertions.assertEquals(0, instant.getEpochSecond() % 60);
        Assertions.assertEquals(0, instant.getNano());
        Assertions.assertFalse(instant.isAfter(Instant.now()));
        Assertions.assertTrue(before.getEpochSecond() - instant.getEpochSecond() < 120);
        Assertions.assertEquals(ZoneOffset.UTC, clock.getZone());
    }
}
