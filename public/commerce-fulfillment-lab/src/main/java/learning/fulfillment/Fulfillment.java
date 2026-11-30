package learning.fulfillment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "fulfillment")
class Fulfillment {
    @Id
    @Column(name = "order_id")
    private UUID orderId;

    @Column(name = "packed_at", nullable = false)
    private Instant packedAt;

    protected Fulfillment() {}

    UUID orderId() {
        return orderId;
    }

    Instant packedAt() {
        return packedAt;
    }
}
