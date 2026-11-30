package learning.fulfillment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;

class FulfillmentStoreTest {
    @Test
    void mapsAnOrderAndPreservesItsFirstPackedTimestampAfterRepeatedDelivery() throws Exception {
        JdbcDataSource dataSource = database();
        UUID orderId = UUID.randomUUID();
        Instant firstPacked = Instant.parse("2026-01-01T10:15:30Z");

        try (var sessions = FulfillmentDatabase.open(dataSource, "validate")) {
            var store = new FulfillmentStore(sessions);
            assertTrue(store.find(orderId).isEmpty());
            assertTrue(store.pack(orderId, firstPacked));
        }

        // Reopen Hibernate against the same database to exclude a session cache.
        try (var sessions = FulfillmentDatabase.open(dataSource, "validate")) {
            var store = new FulfillmentStore(sessions);
            assertFalse(store.pack(orderId, firstPacked.plusSeconds(30)));
            var packed = store.find(orderId).orElseThrow();
            assertEquals(orderId, packed.orderId());
            assertEquals(firstPacked, packed.packedAt());
        }
    }

    @Test
    void competingClaimsPersistTheTimestampOfTheSingleWinner() throws Exception {
        try (var sessions = FulfillmentDatabase.open(database(), "validate");
             var executor = Executors.newFixedThreadPool(2)) {
            var store = new FulfillmentStore(sessions);
            UUID orderId = UUID.randomUUID();
            Instant first = Instant.parse("2026-01-01T10:15:30Z");
            Instant second = first.plusSeconds(30);
            var start = new CountDownLatch(1);
            var left = executor.submit(() -> {
                start.await();
                return store.pack(orderId, first);
            });
            var right = executor.submit(() -> {
                start.await();
                return store.pack(orderId, second);
            });
            start.countDown();
            boolean leftWon = left.get(10, TimeUnit.SECONDS);
            boolean rightWon = right.get(10, TimeUnit.SECONDS);
            assertTrue(leftWon ^ rightWon);
            assertEquals(leftWon ? first : second, store.find(orderId).orElseThrow().packedAt());
        }
    }

    private JdbcDataSource database() throws Exception {
        var dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        try (var connection = dataSource.getConnection(); var statement = connection.createStatement()) {
            statement.execute(Files.readString(Path.of("schema.sql")));
        }
        return dataSource;
    }
}
