package learning.fulfillment;

import io.micronaut.http.HttpResponse;
import io.micronaut.http.HttpStatus;
import io.micronaut.http.annotation.Controller;
import io.micronaut.http.annotation.Get;
import io.micronaut.http.annotation.Put;
import io.micronaut.http.exceptions.HttpStatusException;
import io.micronaut.scheduling.annotation.ExecuteOn;
import io.micronaut.serde.annotation.Serdeable;
import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.TimeoutException;

@Controller("/fulfillments")
@ExecuteOn("fulfillment-io")
class FulfillmentController {
    private final CheckoutReader checkout;
    private final FulfillmentQueue queue;
    private final FulfillmentStore store;

    FulfillmentController(CheckoutReader checkout, FulfillmentQueue queue, FulfillmentStore store) {
        this.checkout = checkout;
        this.queue = queue;
        this.store = store;
    }

    @Put("/{orderId}")
    public HttpResponse<FulfillmentView> submit(UUID orderId) {
        try {
            switch (checkout.stateOf(orderId)) {
                case MISSING -> throw new HttpStatusException(HttpStatus.NOT_FOUND, "Checkout order not found");
                case NOT_CONFIRMED -> throw new HttpStatusException(HttpStatus.CONFLICT, "Checkout order is not confirmed");
                case CONFIRMED -> queue.publish(new PackMessage(orderId));
            }
            return HttpResponse.accepted()
                    .headers(headers -> headers.location(URI.create("/fulfillments/" + orderId)))
                    .body(new FulfillmentView(orderId, "QUEUED", null));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new HttpStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Fulfillment handoff was interrupted");
        } catch (IOException | TimeoutException dependencyFailure) {
            throw new HttpStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Fulfillment handoff unavailable. Retry with the same order ID.");
        }
    }

    @Get("/{orderId}")
    public HttpResponse<FulfillmentView> find(UUID orderId) {
        return store.find(orderId).map(row -> HttpResponse.ok(
                        new FulfillmentView(row.orderId(), "PACKED", row.packedAt())))
                .orElseGet(HttpResponse::notFound);
    }

    @Serdeable
    public record FulfillmentView(UUID orderId, String status, Instant packedAt) {}
}
