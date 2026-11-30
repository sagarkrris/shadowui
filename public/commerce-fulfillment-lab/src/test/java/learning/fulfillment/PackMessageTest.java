package learning.fulfillment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class PackMessageTest {
    @Test
    void retryReusesTheOrderIdentityAcrossEnvelopeAndBody() {
        var original = new PackMessage(UUID.randomUUID());
        assertEquals(original, PackMessage.decode(PackMessage.TYPE,
                original.orderId().toString(), original.body()));
    }

    @Test
    void rejectsUnknownMessageTypeMismatchedIdentityAndInvalidBody() {
        var original = new PackMessage(UUID.randomUUID());
        assertThrows(IllegalArgumentException.class,
                () -> PackMessage.decode("checkout.pack.v2", original.orderId().toString(), original.body()));
        assertThrows(IllegalArgumentException.class,
                () -> PackMessage.decode(PackMessage.TYPE, UUID.randomUUID().toString(), original.body()));
        assertThrows(IllegalArgumentException.class,
                () -> PackMessage.decode(PackMessage.TYPE, original.orderId().toString(), new byte[37]));
    }
}
