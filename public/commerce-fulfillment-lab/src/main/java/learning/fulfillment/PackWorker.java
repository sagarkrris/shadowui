package learning.fulfillment;

import io.micronaut.scheduling.annotation.Scheduled;
import jakarta.inject.Singleton;
import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Singleton
class PackWorker {
    private static final Logger LOG = LoggerFactory.getLogger(PackWorker.class);
    private final FulfillmentQueue queue;
    private final FulfillmentStore store;

    PackWorker(FulfillmentQueue queue, FulfillmentStore store) {
        this.queue = queue;
        this.store = store;
    }

    @Scheduled(fixedDelay = "500ms")
    void pollOnce() {
        try (var channel = queue.openWorkChannel()) {
            var delivery = channel.basicGet(FulfillmentQueue.WORK, false);
            if (delivery == null) {
                return;
            }

            long tag = delivery.getEnvelope().getDeliveryTag();
            PackMessage message;
            try {
                message = PackMessage.decode(delivery.getProps().getType(),
                        delivery.getProps().getMessageId(), delivery.getBody());
            } catch (IllegalArgumentException invalid) {
                LOG.warn("Rejecting invalid pack delivery");
                channel.basicReject(tag, false);
                return;
            }

            try {
                boolean inserted = store.pack(message.orderId(), Instant.now());
                LOG.info("order={} fulfillment={}", message.orderId(), inserted ? "PACKED" : "DUPLICATE");
            } catch (RuntimeException databaseFailure) {
                LOG.warn("Pack transaction failed for order {}", message.orderId(), databaseFailure);
                channel.basicReject(tag, true);
                return;
            }
            channel.basicAck(tag, false);
        } catch (IOException | TimeoutException | RuntimeException brokerFailure) {
            LOG.debug("Pack queue unavailable, leaving unacknowledged work with the broker", brokerFailure);
        }
    }
}
