package learning.fulfillment;

import com.rabbitmq.client.AMQP;
import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.ShutdownSignalException;
import io.micronaut.context.annotation.Value;
import jakarta.annotation.PreDestroy;
import jakarta.inject.Singleton;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

@Singleton
class FulfillmentQueue {
    static final String WORK = "checkout.fulfillment";
    static final String FAILED = "checkout.fulfillment.failed";
    private final ConnectionFactory factory = new ConnectionFactory();
    private Connection connection;

    FulfillmentQueue(@Value("${fulfillment.rabbit.host}") String host,
                     @Value("${fulfillment.rabbit.username}") String username,
                     @Value("${fulfillment.rabbit.password}") String password) {
        factory.setHost(host);
        factory.setUsername(username);
        factory.setPassword(password);
        factory.setAutomaticRecoveryEnabled(false);
        factory.setConnectionTimeout(3_000);
        factory.setHandshakeTimeout(3_000);
        factory.setChannelRpcTimeout(3_000);
    }

    void publish(PackMessage message) throws IOException, TimeoutException, InterruptedException {
        try (var channel = openWorkChannel()) {
            var returned = new AtomicBoolean();
            channel.addReturnListener(ignored -> returned.set(true));
            channel.confirmSelect();
            var properties = new AMQP.BasicProperties.Builder().deliveryMode(2)
                    .messageId(message.orderId().toString()).type(PackMessage.TYPE)
                    .contentType("text/plain").build();
            channel.basicPublish("", WORK, true, properties, message.body());
            channel.waitForConfirmsOrDie(3_000);
            if (returned.get()) {
                throw new IOException("Broker did not route the pack message");
            }
        } catch (ShutdownSignalException brokerFailure) {
            throw new IOException("Broker closed the publish channel", brokerFailure);
        }
    }

    Channel openWorkChannel() throws IOException, TimeoutException {
        Channel channel = connection().createChannel();
        if (channel == null) {
            throw new IOException("Broker did not allocate a channel");
        }
        try {
            channel.queueDeclare(FAILED, true, false, false, null);
            channel.queueDeclare(WORK, true, false, false, Map.of(
                    "x-queue-type", "quorum",
                    "x-delivery-limit", 5,
                    "x-dead-letter-exchange", "",
                    "x-dead-letter-routing-key", FAILED));
            return channel;
        } catch (IOException | RuntimeException failure) {
            try {
                channel.close();
            } catch (IOException | TimeoutException | RuntimeException closeFailure) {
                failure.addSuppressed(closeFailure);
            }
            throw failure;
        }
    }

    private synchronized Connection connection() throws IOException, TimeoutException {
        if (connection == null || !connection.isOpen()) {
            connection = factory.newConnection("commerce-fulfillment");
        }
        return connection;
    }

    @PreDestroy
    synchronized void close() throws IOException {
        if (connection != null) {
            connection.close();
        }
    }
}
