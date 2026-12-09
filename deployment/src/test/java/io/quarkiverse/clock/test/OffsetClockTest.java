package io.quarkiverse.clock.test;

import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;

import jakarta.inject.Inject;

import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import io.quarkus.test.QuarkusExtensionTest;

public class OffsetClockTest {

    @RegisterExtension
    static final QuarkusExtensionTest unitTest = new QuarkusExtensionTest()
            .setArchiveProducer(() -> ShrinkWrap.create(JavaArchive.class))
            .overrideConfigKey("quarkus.clock.type", "offset")
            .overrideConfigKey("quarkus.clock.offset", "PT5M");

    @Inject
    Clock clock;

    @Test
    public void testOffsetClockIsAheadOfSystemClock() {
        long difference = clock.millis() - System.currentTimeMillis();
        Assertions.assertTrue(Math.abs(difference - Duration.ofMinutes(5).toMillis()) < 1000,
                "Expected the clock to be 5 minutes ahead, but it differs by " + difference + " ms");
        Assertions.assertEquals(ZoneOffset.UTC, clock.getZone());
    }
}
