# Fulfill confirmed commerce orders

Run the Spring checkout services first, then add a Micronaut warehouse service.
Follow one order UUID from Spring HTTP through Kafka-backed reservation and
payment, then through a RabbitMQ work queue to Hibernate and PostgreSQL. The
warehouse marks the order `PACKED` in a simulated shop. It makes no shipping or
payment-provider call.

## Run both parts

Install Docker with the Compose v2 plugin and start its daemon. Allow local ports
8081–8084 and use Bash, curl and uuidgen. Image downloads and the Maven container
build need access to the public image registry and Maven Central.

1. In the base checkout lab folder (`public/microservices-spring-lab` in a
   ShadowUI checkout), run `docker compose up --build -d`. Check Inventory:
   `curl -fsS http://127.0.0.1:8082/stock`.
2. In this fulfillment folder (`public/commerce-fulfillment-lab` in a ShadowUI
   checkout), run `docker compose config --quiet`, then
   `docker compose up --build -d` and `docker compose ps`. The overlay assumes
   the base project's default Compose name, `checkout-lab`. It joins the
   external `checkout-lab_default` network to call the Orders service by name.
3. From this directory, run `bash scripts/verify.sh`. Use a base stack with
   at least one stock unit available. The script creates one approved order
   and one cancelled order and checks duplicate processing on the real
   RabbitMQ and PostgreSQL containers.

## Trace one handoff

```bash
ORDER=$(uuidgen | tr '[:upper:]' '[:lower:]')
curl -i -X PUT "http://127.0.0.1:8081/orders/$ORDER?decision=APPROVE"
curl -fsS "http://127.0.0.1:8081/orders/$ORDER"
```

Repeat the second command until the status is `CONFIRMED`. A `CANCELLED`
order cannot be fulfilled. The checkout uses Kafka for the inventory and
payment workflow. Its public status endpoint supplies the terminal decision.

```bash
curl -i -X PUT "http://127.0.0.1:8084/fulfillments/$ORDER"
curl -fsS "http://127.0.0.1:8084/fulfillments/$ORDER"
docker compose logs --tail=25 fulfillment
```

The PUT returns `202` after a RabbitMQ publisher confirm. It returns `404`
for an unknown checkout ID and `409` for a known order that has not confirmed.
Poll the GET until it returns `PACKED` and a `packedAt` timestamp. A missing
fulfillment record returns `404` while the job is pending or if no job exists.

Repeat the same PUT and wait for the worker to log `DUPLICATE`. The order
keeps its first packed timestamp. Inspect both sides of the acknowledgment:

```bash
docker compose exec -T rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged
docker compose exec -T fulfillment-db psql -U fulfillment -d fulfillment \
  -c 'select order_id, packed_at from fulfillment order by packed_at'
```

## Walk through a broker outage

Stop RabbitMQ with `docker compose stop rabbitmq` and resubmit the same
confirmed order ID. The API reports `503` when a handoff cannot be confirmed.
Restart the broker with `docker compose start rabbitmq`, wait for it to be
healthy and retry the same PUT. A timeout can also follow a successful
publication, so reuse the original order ID. The worker acknowledges duplicates
after checking the database outcome. The fulfillment row remains stable.

## How the guarantees fit together

- `CheckoutReader` reads the Spring service over HTTP. The checkout lab
  exposes an order status endpoint and Kafka reply topics. This overlay uses
  an explicit handoff from the caller after the status reaches
  `CONFIRMED`. An undispatched handoff has no work item yet. A production
  system that must discover every confirmation automatically needs a durable
  terminal event and a relay or reconciler as part of the integration design.
- `FulfillmentQueue` publishes a persistent message to a durable quorum work
  queue. The UUID is both the payload and the stable message ID for this one
  fulfillment action. The publisher uses mandatory routing and a confirm.
  The load is deliberately small. The example polls through a dedicated
  channel per attempt and reuses a single broker connection.
- `PackWorker` reads with manual acknowledgment. It calls
  `FulfillmentStore.pack`, which uses a Hibernate transaction to execute a
  PostgreSQL `INSERT ... ON CONFLICT DO NOTHING`. The primary key is the
  order UUID. Hibernate maps a lookup back to the stored fulfillment entity.
  After the transaction commits, the worker acknowledges the delivery. If it
  loses the connection in this gap, a retry reads as a duplicate and the
  original database outcome survives.
- An invalid work item is rejected to the failed queue. A failed write is
  requeued and the quorum queue limits repeated unsuccessful deliveries.
  Inspect the failed queue before any deliberate replay. Replaying the same
  order can safely recover a missing record or confirm an existing result.
  Dead-letter transfer uses the broker's default policy in this single-node
  exercise. A deployed system should choose its retry, dead-letter safety and
  operator recovery policy explicitly.
- This is a local exercise with a single RabbitMQ node, separate databases,
  local credentials, and host HTTP bound to loopback. It models a persistent
  packing record. An external shipping provider needs its own idempotency and
  reconciliation contract before the claim can include an external effect.

Run `mvn -B test` with Java 21 for message validation and Hibernate tests
against H2 in PostgreSQL compatibility mode. Those tests check repeat and
concurrent claims. Use `bash scripts/verify.sh` for the actual
Spring–Kafka–RabbitMQ–Hibernate–PostgreSQL path.

Stop the overlay with `docker compose down` before stopping the base checkout
project. This keeps their volumes. In a throwaway lab, add `--volumes` to the
respective `down` command when you deliberately want to erase its data.

## Interview checkpoint

**Where would you acknowledge the RabbitMQ delivery?** “I acknowledge only
after the Hibernate transaction commits. If the worker loses its connection
after the commit, the broker may deliver the same job again. A PostgreSQL
unique key on the order ID ensures the packing record is inserted once, and
I can acknowledge the duplicate after observing the existing outcome.”

**Does the publisher confirm prove the order was packed?** “The publisher
confirm tells my service that RabbitMQ accepted the publish. The consumer
acknowledgment is a separate message, and the fulfillment GET gives the
durable application outcome. I would exercise the workflow until the GET
returns the same packed timestamp even after replay.”

Read the [RabbitMQ confirm and acknowledgment guide](https://www.rabbitmq.com/docs/confirms),
[PostgreSQL INSERT reference](https://www.postgresql.org/docs/17/sql-insert.html),
and [Hibernate ORM 6.6 user guide](https://docs.jboss.org/hibernate/orm/6.6/userguide/html_single/Hibernate_User_Guide.html).
