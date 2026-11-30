package learning.fulfillment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import io.micronaut.json.JsonMapper;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class CheckoutReaderTest {
    @Test
    void gatesHandoffOnTheConfirmedSpringOrder() throws IOException {
        UUID id = UUID.randomUUID();
        var reader = new CheckoutReader(URI.create("http://localhost"), JsonMapper.createDefault());
        try {
            assertEquals(CheckoutReader.HandoffState.MISSING, reader.readState(id, 404, new byte[0]));
            assertEquals(CheckoutReader.HandoffState.CONFIRMED, reader.readState(id, 200, body(id, "CONFIRMED")));
            for (String status : new String[] {"RESERVING", "PAYING", "COMPENSATING", "CANCELLED"}) {
                assertEquals(CheckoutReader.HandoffState.NOT_CONFIRMED, reader.readState(id, 200, body(id, status)));
            }
        } finally {
            reader.close();
        }
    }

    @Test
    void rejectsMismatchedIdentificationAndUnrecognizedUpstreamState() {
        UUID id = UUID.randomUUID();
        var reader = new CheckoutReader(URI.create("http://localhost"), JsonMapper.createDefault());
        try {
            assertThrows(IOException.class, () -> reader.readState(id, 200, body(UUID.randomUUID(), "CONFIRMED")));
            assertThrows(IOException.class, () -> reader.readState(id, 200, body(id, "NEW_STATUS")));
            assertThrows(IOException.class, () -> reader.readState(id, 503, body(id, "CONFIRMED")));
        } finally {
            reader.close();
        }
    }

    private byte[] body(UUID id, String state) {
        return """
                {"orderId":"%s","decision":"APPROVE","status":"%s"}
                """.formatted(id, state).getBytes(StandardCharsets.UTF_8);
    }
}
