package io.quarkiverse.clock.it;

import static io.quarkiverse.clock.Clocks.useClock;
import static io.quarkiverse.clock.Clocks.withClock;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import io.quarkiverse.clock.Clocks.ClockScope;
import io.quarkus.test.junit.QuarkusTest;

@QuarkusTest
public class WithClockResourceTest {

    private static final Clock NEW_YEAR_2030 = Clock.fixed(Instant.parse("2030-01-01T00:00:00Z"), ZoneOffset.UTC);

    @Test
    public void testWithClockAppliesToEndpointsAndRestores() {
        withClock(NEW_YEAR_2030, () -> {
            given().when().get("/clock/now").then().statusCode(200).body(is("2030-01-01T00:00:00Z"));
        });

        given().when().get("/clock/now").then().statusCode(200).body(is("2000-01-01T00:00:00Z"));
    }

    @Test
    public void testUseClockAppliesUntilClosed() {
        try (ClockScope scope = useClock(NEW_YEAR_2030)) {
            given().when().get("/clock/now").then().statusCode(200).body(is("2030-01-01T00:00:00Z"));
        }

        given().when().get("/clock/now").then().statusCode(200).body(is("2000-01-01T00:00:00Z"));
    }
}
