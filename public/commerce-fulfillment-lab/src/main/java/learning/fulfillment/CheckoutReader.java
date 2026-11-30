package learning.fulfillment;

import io.micronaut.context.annotation.Value;
import io.micronaut.json.JsonMapper;
import io.micronaut.serde.annotation.Serdeable;
import jakarta.annotation.PreDestroy;
import jakarta.inject.Singleton;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

@Singleton
class CheckoutReader {
    private static final Duration TIMEOUT = Duration.ofSeconds(3);
    private final URI origin;
    private final JsonMapper json;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();

    CheckoutReader(@Value("${checkout.origin}") URI origin, JsonMapper json) {
        this.origin = origin;
        this.json = json;
    }

    HandoffState stateOf(UUID orderId) throws IOException, InterruptedException {
        var request = HttpRequest.newBuilder(origin.resolve("/orders/" + orderId))
                .timeout(TIMEOUT).GET().build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
        return readState(orderId, response.statusCode(), response.body());
    }

    HandoffState readState(UUID orderId, int statusCode, byte[] body) throws IOException {
        if (statusCode == 404) {
            return HandoffState.MISSING;
        }
        if (statusCode != 200) {
            throw new IOException("Checkout status lookup failed");
        }
        var order = json.readValue(body, CheckoutOrder.class);
        if (order == null || !orderId.equals(order.orderId()) || order.status() == null) {
            throw new IOException("Checkout response did not identify the requested order");
        }
        return switch (order.status()) {
            case "CONFIRMED" -> HandoffState.CONFIRMED;
            case "CANCELLED", "RESERVING", "PAYING", "COMPENSATING" -> HandoffState.NOT_CONFIRMED;
            default -> throw new IOException("Checkout returned an unknown status");
        };
    }

    enum HandoffState { MISSING, NOT_CONFIRMED, CONFIRMED }

    @PreDestroy
    void close() {
        client.close();
    }

    @Serdeable
    public record CheckoutOrder(UUID orderId, String status, String decision) {}
}
