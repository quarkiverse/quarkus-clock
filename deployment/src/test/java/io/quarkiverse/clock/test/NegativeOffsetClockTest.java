package io.quarkiverse.clock.test;

import java.time.Clock;
import java.time.Duration;
import java.time.ZoneId;

import jakarta.inject.Inject;

import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import io.quarkus.test.QuarkusExtensionTest;

public class NegativeOffsetClockTest {

    @RegisterExtension
    static final QuarkusExtensionTest unitTest = new QuarkusExtensionTest()
            .setArchiveProducer(() -> ShrinkWrap.create(JavaArchive.class))
            .overrideConfigKey("quarkus.clock.type", "offset")
            .overrideConfigKey("quarkus.clock.offset", "-PT1H")
            .overrideConfigKey("quarkus.clock.time-zone", "Asia/Tokyo");

    @Inject
    Clock clock;

    @Test
    public void testOffsetClockIsBehindSystemClockInConfiguredZone() {
        long difference = clock.millis() - System.currentTimeMillis();
        Assertions.assertTrue(Math.abs(difference + Duration.ofHours(1).toMillis()) < 1000,
                "Expected the clock to be 1 hour behind, but it differs by " + difference + " ms");
        Assertions.assertEquals(ZoneId.of("Asia/Tokyo"), clock.getZone());
    }
}
