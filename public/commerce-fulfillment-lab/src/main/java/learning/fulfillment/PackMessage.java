package learning.fulfillment;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

record PackMessage(UUID orderId) {
    static final String TYPE = "checkout.pack.v1";

    byte[] body() {
        return orderId.toString().getBytes(StandardCharsets.US_ASCII);
    }

    static PackMessage decode(String type, String messageId, byte[] body) {
        if (!TYPE.equals(type) || body.length != 36) {
            throw new IllegalArgumentException("Unexpected pack message type or length");
        }
        String text = new String(body, StandardCharsets.US_ASCII);
        UUID id = UUID.fromString(text);
        if (!id.toString().equals(text) || !text.equals(messageId)) {
            throw new IllegalArgumentException("Pack message ID does not match its canonical body");
        }
        return new PackMessage(id);
    }
}
