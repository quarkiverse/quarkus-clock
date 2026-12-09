package io.quarkiverse.clock.it;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;

import org.junit.jupiter.api.Test;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;

@QuarkusTest
@TestProfile(OffsetClockResourceTest.OffsetProfile.class)
public class OffsetClockResourceTest {

    public static class OffsetProfile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("quarkus.clock.type", "offset", "quarkus.clock.offset", "PT5M");
        }
    }

    @Test
    public void testNowIsFiveMinutesAhead() {
        Instant now = Instant.parse(given().when().get("/clock/now").then().statusCode(200).extract().body().asString());

        Duration ahead = Duration.between(Instant.now(), now);
        assertTrue(ahead.compareTo(Duration.ofMinutes(4)) > 0 && ahead.compareTo(Duration.ofMinutes(6)) < 0,
                "Expected the clock to be 5 minutes ahead, but it is " + ahead);
    }
}
