package io.quarkiverse.clock;

import java.time.Clock;
import java.util.Objects;
import java.util.function.Supplier;

import io.quarkus.arc.Arc;
import io.quarkus.arc.ArcContainer;
import io.quarkus.arc.ClientProxy;

/**
 * Replaces the injected {@code Clock} for a block of code or a test, then restores the previous clock.
 * <p>
 * Every injection point of {@code Clock} sees the replacement while it is in place, including beans that were injected
 * before the call. Code that called {@code ClientProxy.unwrap(clock)} and kept the result keeps the old instance.
 * <p>
 * Intended for tests that run inside the application, such as {@code @QuarkusTest}. It has no effect on
 * {@code @QuarkusIntegrationTest}, where the application runs in a separate process.
 */
public final class Clocks {

    private Clocks() {
    }

    /**
     * Runs {@code block} with {@code clock} as the injected clock, then restores the previous clock.
     */
    public static void withClock(Clock clock, Runnable block) {
        Objects.requireNonNull(block, "block");
        try (ClockScope scope = useClock(clock)) {
            block.run();
        }
    }

    /**
     * Runs {@code block} with {@code clock} as the injected clock, then restores the previous clock.
     *
     * @return the result of {@code block}
     */
    public static <T> T withClock(Clock clock, Supplier<T> block) {
        Objects.requireNonNull(block, "block");
        try (ClockScope scope = useClock(clock)) {
            return block.get();
        }
    }

    /**
     * Makes {@code clock} the injected clock until the returned scope is closed.
     * <p>
     * Use it in a try-with-resources block, or open it in {@code @BeforeEach} and close it in {@code @AfterEach} to
     * replace the clock for a whole test. Close nested scopes in reverse order of opening.
     */
    public static ClockScope useClock(Clock clock) {
        Objects.requireNonNull(clock, "clock");
        ArcContainer container = Arc.container();
        if (container == null || !container.isRunning()) {
            throw new IllegalStateException(
                    "The clock can only be replaced while the Quarkus application is running, e.g. in a @QuarkusTest");
        }
        ClockProducer producer = ClientProxy.unwrap(container.instance(ClockProducer.class).get());
        return new ClockScope(producer, producer.replace(clock));
    }

    /**
     * A replacement of the injected clock. {@link #close()} restores the clock that was injected before.
     */
    public static final class ClockScope implements AutoCloseable {

        private final ClockProducer producer;
        private final Clock previous;
        private boolean closed;

        private ClockScope(ClockProducer producer, Clock previous) {
            this.producer = producer;
            this.previous = previous;
        }

        /**
         * Restores the previous clock. Calling it again has no effect.
         */
        @Override
        public void close() {
            if (!closed) {
                closed = true;
                producer.replace(previous);
            }
        }
    }
}
