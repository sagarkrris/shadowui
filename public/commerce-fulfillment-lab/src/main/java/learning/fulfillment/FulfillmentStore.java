package learning.fulfillment;

import jakarta.inject.Singleton;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.hibernate.SessionFactory;

@Singleton
class FulfillmentStore {
    private final SessionFactory sessions;

    FulfillmentStore(SessionFactory sessions) {
        this.sessions = sessions;
    }

    boolean pack(UUID orderId, Instant packedAt) {
        return sessions.fromTransaction(session -> session.createNativeMutationQuery("""
                insert into fulfillment (order_id, packed_at) values (:id, :time)
                on conflict do nothing
                """).setParameter("id", orderId)
                .setParameter("time", packedAt)
                .executeUpdate() == 1);
    }

    Optional<Fulfillment> find(UUID orderId) {
        return sessions.fromTransaction(session ->
                Optional.ofNullable(session.find(Fulfillment.class, orderId)));
    }
}
