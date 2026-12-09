package io.quarkiverse.clock.test;

import java.time.Clock;

import jakarta.inject.Inject;

import org.jboss.shrinkwrap.api.ShrinkWrap;
import org.jboss.shrinkwrap.api.spec.JavaArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import io.quarkus.test.QuarkusExtensionTest;

public class MissingOffsetClockTest {

    @RegisterExtension
    static final QuarkusExtensionTest unitTest = new QuarkusExtensionTest()
            .setArchiveProducer(() -> ShrinkWrap.create(JavaArchive.class))
            .overrideConfigKey("quarkus.clock.type", "offset");

    @Inject
    Clock clock;

    @Test
    public void testOffsetIsRequired() {
        RuntimeException e = Assertions.assertThrows(RuntimeException.class, clock::instant);
        Assertions.assertTrue(messages(e).contains("quarkus.clock.offset must be set"),
                () -> "Unexpected error: " + messages(e));
    }

    private static String messages(Throwable e) {
        StringBuilder messages = new StringBuilder();
        for (Throwable t = e; t != null; t = t.getCause()) {
            messages.append(t.getMessage()).append('\n');
        }
        return messages.toString();
    }
}
