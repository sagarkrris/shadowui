# Set 51 — Reconciling side effects after partial repair

7 December 2026 · S51-Q01–S51-Q12

Assume Java 21 without preview features, Spring Boot 3.5 with Spring Framework 6.2, Hibernate ORM 6.6, PostgreSQL 17, and Kafka Connect 4.0 where named. Reconciliation means comparing recorded intent with evidence of what each system actually did. The service examples are illustrative. The two coding exercises use pseudocode.

**1. A Java repair summary treats a null decision as preserving the old value. Why do some keys disappear?**

**Say aloud:** “I would read the contract of Map.merge before treating it as a generic conflict resolver. When a key has no non-null value, merge installs the supplied non-null value without calling the function. When there is an existing value, a null result from the function removes the entry. If my repair ledger needs to distinguish pending, confirmed and contradictory, I would give those states explicit values. I would define which transitions are allowed and keep the old value by returning it. If an incoming observation needs validation even for a new key, I would validate before merge or use compute to handle both cases. That preserves the distinction between an unknown outcome and a key we have never seen.”

**Example:** A confirmed receipt followed by an inconclusive observation should leave the entry confirmed. Returning the previous value preserves it. Returning null deletes it.

**Deep dive / verification:** Test missing keys, contradictions, normal replays and legitimate removal. A concurrent map can make this one-key transition atomic in memory. It cannot protect a second key or record a durable decision by itself. Keep the merge function free of remote calls.

**Follow-ups:** What does merge do with a present null value in a HashMap? It treats the key as lacking a non-null value and installs the incoming value directly.

**Primary references:** [Java 21 Map.merge](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Map.html#merge(K,V,java.util.function.BiFunction)), [Java 21 ConcurrentHashMap.merge](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html#merge(K,V,java.util.function.BiFunction)).

---

**2. Two Java workers check a repair queue's size before enqueueing. Why can the queue still exceed the limit?**

**Say aloud:** “ConcurrentLinkedQueue lets threads enqueue and dequeue safely, but it is unbounded. Its size operation traverses the queue and can give an inaccurate answer while the queue changes. Even with an exact count, reading it and then adding a job leaves a gap in which another producer can add one. When the requirement is to cap waiting work, I would use a fixed-capacity ArrayBlockingQueue and let offer decide whether an item fits. I would define what happens to a rejected item, such as leaving it eligible in a durable work table. I would track active jobs separately, because a worker frees a queue slot when it takes a job and may keep using resources until much later.”

**Example:** With 99 jobs in a nominal 100-slot queue, both producers see 99 and insert. With a real capacity of 100 and no consumer activity, only one offer can succeed.

**Deep dive / verification:** Hold consumers back and release two producers against one remaining slot with a barrier. Verify that exactly one enqueue is acknowledged. Bounded queue capacity counts elements, so variable payload sizes or active work may require a separate budget. An untimed offer avoids waiting for space, though the implementation may contend on its internal lock.

**Follow-ups:** Could an atomic counter replace the queue? A reservation counter can help bound a weighted total, but producers and consumers must release reservations exactly once across failure and completion. Use the queue's own admission check for a simple slot limit.

**Primary references:** [Java 21 ConcurrentLinkedQueue](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentLinkedQueue.html), [Java 21 ArrayBlockingQueue](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ArrayBlockingQueue.html).

---

**3. A custom JFR event meant to capture slow repairs is missing from the recording. What would you check?**

**Say aloud:** “Java Flight Recorder, or JFR, records JVM and application events using configurable settings. I would first confirm that a recording was active and that the custom event type was enabled. Then I would check where the repair event starts and ends. If we want to diagnose a slow database call, the measured interval must include that call. I would end the timing, ask shouldCommit whether the event meets the active settings, populate expensive diagnostic fields only when needed, and commit the event. I would record outcome on the failure path as well. A threshold deliberately excludes short events, so I would keep a separate metric for total repairs and failures. This recording helps explain slow calls but cannot establish that other calls never happened.”

**Example:** A recording uses a 20 ms minimum duration. A 34 ms repair can be eligible. Timing only the 2 ms local result mapping leaves the slow call outside the event.

**Deep dive / verification:** Use an isolated recording and verify fast, slow and throwing scenarios against the event's duration and outcome. With multiple running recordings, the event API evaluates eligibility using the minimum threshold. Check the configuration and output you intend to analyze. Keep secrets and customer payloads out of event fields because recordings may be shared for diagnosis.

**Follow-ups:** Does isEnabled replace shouldCommit? It tells you whether the event is enabled in an active recording. It does not apply the duration test.

**Primary reference:** [Java 21 JFR Event](https://docs.oracle.com/en/java/javase/21/docs/api/jdk.jfr/jdk/jfr/Event.html).

---

**4. Spring commits a repair in the ledger database but rolls back the customer-view update. What did the transaction qualifier select?**

**Say aloud:** “A Spring transaction manager controls the resources participating in its transaction. A qualifier on Transactional selects the manager; it does not combine independent managers into a distributed transaction. I would map each repository to its actual data source and verify when each transaction commits. If the ledger is authoritative and the customer view can lag, I would write the ledger change and an outbox entry in one ledger transaction. An outbox is a table of durable work to publish after commit. A separate worker can then retry the view update by repair ID and report its outcome. If the requirement is synchronous atomicity across both stores, I would first consider storing the invariant in one database or explicitly evaluate coordinated commit support and its failure modes.”

**Example:** The orchestrator calls a Spring-managed ledger operation that commits, then a separately managed view operation that rolls back. Reversing the call order could leave the committed view ahead of the ledger.

**Deep dive / verification:** Test both failure orders with two real data sources and read committed state from fresh connections. Let a failed view attempt retry from the durable ledger intent if the design permits lag. The outbox adds delivery delay and replay handling. Check the customer-facing status contract during that gap.

**Follow-ups:** Would putting both annotations on one method solve it? Selecting a transaction manager defines one boundary. Atomicity across separately managed resources requires an architecture that actually coordinates them.

**Primary reference:** [Spring Framework 6.2 Transactional transactionManager attribute](https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/transaction/annotation/Transactional.html#transactionManager()).

---

**5. A Hibernate repair changes a supplier code and cannot find that supplier by its new code in the same session. Why?**

**Say aloud:** “A natural ID is a business identifier used for lookup, such as a supplier code, while the primary key can stay stable. Hibernate keeps a session-level mapping from natural IDs to primary keys. If the application changes a natural ID on a managed entity, that mapping can temporarily lag the Java object. Hibernate's natural-ID lookup synchronizes pending changes by default for mutable natural IDs. I would check whether the caller disabled that check as an optimization. In a workflow that renames codes, I would keep synchronization enabled or use the stable primary key while the command runs. I would test the new and old code in the same session before flush, then verify what another transaction can resolve after commit.”

**Example:** Supplier 42 uses `@NaturalId(mutable = true)` for its code. The code changes from `NORTH-07` to `NORTH-12` in memory. A lookup for the new code with synchronization disabled can miss before Hibernate sends the pending update to the database. A synchronized lookup can resolve the managed supplier.

**Deep dive / verification:** Define the uniqueness scope in the database and verify collision handling with another writer. A lookup-time synchronization check has a cost when many managed entities may have changed. Only consider disabling it in a scope that guarantees no relevant pending changes. Session synchronization does not create a permanent alias or publish uncommitted state to other transactions.

**Follow-ups:** How would you support partners who keep the old code? Store an explicit alias with its own uniqueness and lifecycle rules, or give partners a stable external identifier.

**Primary reference:** [Hibernate ORM 6.6 user guide, §3.10.3 Natural Id Mutability and Caching](https://docs.hibernate.org/orm/6.6/userguide/html_single/).

---

**6. A repair batch inserts replacements before their parent rows exist. How can PostgreSQL check the references before the final commit?**

**Say aloud:** “A foreign key requires a reference to point to an existing parent. A deferrable foreign key can postpone that check within a transaction so a batch can temporarily insert a child before its parent. Once the batch writes both sides, I can switch the named constraint to immediate. PostgreSQL then checks the outstanding changes at that statement, and subsequent statements use immediate checking unless the mode changes again. If the check fails, the repair must follow its rollback policy before continuing. I would still wait for the database commit before recording a successful repair outside that transaction. Passing this check means that the selected constraints passed at that point. Other constraints and the transaction itself can still fail later.”

**Example:** In one transaction, defer `repair_parent_fk`, insert child 6 pointing to parent 9, insert parent 9, then set `repair_parent_fk` to immediate. Omitting parent 9 makes the immediate check fail.

**Deep dive / verification:** Use a deferrable foreign key and test against the actual schema with a valid parent, a missing parent, and a later delete. Scope the check to an unambiguous constraint name. Deferral changes timing, so a large repair can postpone substantial work until the check and earlier stages can see incomplete state inside the transaction.

**Follow-ups:** Can the same command defer NOT NULL? PostgreSQL checks NOT NULL and CHECK constraints during row modification. Choose a valid write sequence for those requirements.

**Primary reference:** [PostgreSQL 17 SET CONSTRAINTS](https://www.postgresql.org/docs/17/sql-set-constraints.html).

---

**7. Kafka Connect rejects one correction in a sink batch. Which records can the connector safely report as failed?**

**Say aloud:** “A sink connector consumes Kafka records and writes them into another system. A dead-letter queue is a separate topic for records that could not be processed under an agreed policy. I would only report a record as rejected if I have evidence that the target rejected that specific record without applying it. In a custom Connect sink, the errant-record reporter can write those records to the error topic before the framework commits their offsets. A batch timeout is different because the target might have applied a prefix, the entire batch or none of it. For that case I would keep the outcome unknown, use stable per-record operation identifiers and resolve the destination state before retrying. Offset progress measures consumption, so I would verify repair completion using destination outcomes as well.”

**Example:** A destination response explicitly rejects record B for a missing required field and independently confirms A. Report B under the agreed policy. If the entire request times out with no receipts, A and B may both need reconciliation.

**Deep dive / verification:** Confirm that the connector actually supports this path and that its target distinguishes application from rejection. Test partial application, redelivery, and a failed write to the dead-letter topic. Error reporting adds a durable recovery step and can expose payloads, so restrict access and set a retention policy.

**Follow-ups:** Is the reporter's return proof that the record is in the error topic? It returns a future. A successful wait establishes the reported write, and Connect waits for reported records before calling the task's pre-commit hook.

**Primary references:** [Kafka Connect 4.0 error reporting](https://kafka.apache.org/40/kafka-connect/user-guide/), [Kafka Connect 4.0 ErrantRecordReporter](https://kafka.apache.org/40/javadoc/org/apache/kafka/connect/sink/ErrantRecordReporter.html).

---

**8. Two downstream services expose different version numbers. How do you prove both now reflect the same repair?**

**Say aloud:** “A service revision only has an ordering meaning inside the system that issued it. I would track a repair identifier and the expected result for each downstream service. For every required destination, I would record the corresponding operation and which version its evidence refers to. I would mark the repair complete only after each destination meets its own acceptance rule. For a serving index, that may require a real read using the same path as a customer, because acknowledging a write can precede its visibility. If a later command supersedes this repair, I would mark it superseded only with evidence that the newer state covers the original requirement. That gives operators a reason to retry one target while leaving a confirmed target alone.”

**Example:** The ledger uses revision 14, the billing view reports revision 880 and search reports generation 33. Each is meaningful when tied to the same repair and expected field values. Comparing the three counters numerically cannot prove agreement.

**Deep dive / verification:** Persist per-destination state and the evidence used to advance it. Reject stale completions for an older desired state. Test reversed acknowledgments, an unavailable destination, and a healthy write path paired with a stale read replica. Completion across services adds latency and needs a visible pending state.

**Follow-ups:** Does HTTP 202 count as applied? It communicates acceptance for processing. Follow the operation's status contract to determine whether it completed and, where required, whether the result is readable.

**Primary reference:** [RFC 9110 on 202 Accepted](https://www.rfc-editor.org/rfc/rfc9110.html#name-202-accepted).

---

**9. A partner signs HTTP repair receipts. What should a verifier require before trusting one?**

**Say aloud:** “An HTTP message signature authenticates the components that the signer covered. I would define which components our receipt protocol requires, including the response status and a content digest. A content digest is a hash of the message content. After checking the signature with a trusted key, I would independently recompute that digest from the received content. The authenticated body would have to name the correct repair, tenant and outcome, and I would check that the signing partner is authorized for that tenant. I would also define freshness and replay rules based on the receipt's purpose. Finally, I would distinguish a signed acceptance from a signed statement of completion. Both can be authentic, but they support different state transitions in our repair ledger.”

**Example:** A signed receipt for repair R4 of tenant T says accepted. The verifier can record acceptance for R4. It needs a completion receipt or another authorized observation before confirming the effect.

**Deep dive / verification:** Require the covered components and allowed algorithms by policy. Test changed content, missing signed fields, wrong tenant, expired freshness metadata when required, and valid duplicate delivery. Account for content transformations by intermediaries and keep enough trusted verification context for legitimate historical evidence.

**Follow-ups:** Is checking the signature on Content-Digest enough? That authenticates the hash value. Recompute it over the received message content and compare it with the signed value under the protocol's digest rules.

**Primary references:** [RFC 9421 HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421.html), [RFC 9530 Digest Fields](https://www.rfc-editor.org/rfc/rfc9530.html).

---

**10. A customer already received an incorrect notification. How should the repair account for the original send?**

**Say aloud:** “I would treat the original send as an independent side effect with its own history. Fixing the source data cannot make a message disappear from a recipient's inbox. I would identify the affected recipients and original notification IDs, correct the authoritative state, then decide who needs a new message under the product and privacy rules. I would link that correction to the original send and give it a stable identifier. The correction should describe the current truth and any action the customer needs to take. If delivery is ambiguous because the provider timed out, I would look up the original provider operation or retry only under its documented deduplication contract. I would distinguish provider acceptance from delivery and keep unresolved cases visible for an operator.”

**Example:** The notification incorrectly states that a booking was cancelled. After verifying the booking is active, send the affected recipient a correction that names the booking and says whether they need to take any action.

**Deep dive / verification:** Keep the authoritative update and durable correction intent together if they share a database. Track approval, enqueue, provider acceptance and delivery as distinct observations where available. Test a crash after the provider accepted the send, an unknown timeout, and two repairs of the same original notification. Store only the recipient and message evidence required by policy.

**Follow-ups:** When would you suppress a correction? A confirmed unsent original can be withdrawn from the send queue if the withdrawal wins atomically against a sender's claim. An ambiguous original needs a decision based on the cost of confusion and the evidence available.

---

**11. Pair expected operations with observed receipts when keys repeat**

You receive two finite lists in stable input order. Each occurrence has a non-null key. Two occurrences may pair if their complete keys are equal. Return pairs and unmatched positions on both sides. Use each occurrence at most once, and match repeats in first-come order within each key.

**Say aloud:** “I would index the receipt positions by key, keeping a queue for each key so the first position inserted is the first one removed. Then I scan expected operations in order. For an operation with a waiting receipt under its key, I remove the first receipt position and emit the pair. If there is no receipt, I mark that operation missing. I also track which receipt positions were used so I can return unused ones in input order. Removing a position ensures it cannot satisfy another operation. For each key, this matches as many occurrences as the smaller count on either side, so no other equality-only algorithm can produce more pairs. A set would lose the multiplicity and the positions.”

**Example:** Expected keys are `[A, B, A, A]` and receipts are `[A, A, C]`. Pairs by zero-based index are `(0,0)` and `(2,1)`. Expected positions 1 and 3 are missing and receipt position 2 is extra.

```text
for j, key in receipts:
  byKey[key].append(j)
for i, key in expected:
  waiting = byKey.get(key)
  if waiting has entries:
    j = waiting.removeFirst()
    used[j] = true
    emit pair (i, j)
  else:
    emit missing i
emit unused j in input order
```

**Deep dive / verification:** With expected constant-time hashing and fixed-size keys, time is expected `O(n + m)` and auxiliary space is `O(m)` beyond output, for `n` expected items and `m` receipts. Test empty lists, all keys equal, all keys disjoint and repeated positions interleaved by key. In a real system, equality must include all relevant identity fields. Interchangeable keys alone cannot establish why a particular receipt was emitted.

**Follow-ups:** What changes if a receipt must fall in a time window for that operation? Equality alone no longer defines an interchangeable group. Choosing the earliest receipt blindly can spend the only valid receipt for another operation, so use the time-window structure or model valid pairs explicitly.

**Primary reference:** [Java 21 ArrayDeque operation costs](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayDeque.html).

---

**12. Find the cheapest set of repair nodes that covers all flagged leaves**

A rooted tree represents nested repair scopes. Selecting a node repairs every flagged leaf below it, including the node itself if it is a leaf. Every node has a nonnegative selection cost. It is allowed to repair unflagged leaves under a selected scope. Return the minimum cost.

**Say aloud:** “I would solve smaller subtrees before their parents, which is dynamic programming when I reuse each computed subtree result. A flagged leaf costs its own repair price. An unflagged leaf costs zero. At an internal node I can either select the node and cover every flagged leaf beneath it, or pay for the best repairs inside each child. The child subtrees are disjoint, so if I skip the parent their costs add independently. I take the cheaper of the parent price and that sum. This also gives zero for a subtree with no flagged leaves, since all its child costs are zero and prices are nonnegative. The root result answers the whole problem. I would store each decision if the caller needs the chosen scopes.”

**Example:** A root costs 9. One child branch can cover its flagged leaves for 4. A flagged leaf on the other branch costs 3. Selecting those two scopes costs 7. If the root costs 6, selecting the root is cheaper.

```text
for u in child-first order:
  if u is a leaf:
    best[u] = 0
    if flagged[u]:
      best[u] = cost[u]
  else:
    split = 0
    for v in children[u]:
      split += best[v]
    best[u] = min(cost[u], split)
return best[root]
```

**Deep dive / verification:** For a valid tree with `V` nodes, time and auxiliary space are `O(V)`. Use an iterative traversal for deep trees. Use exact arithmetic or bound intermediate sums even if the final minimum fits. Compare with explicit enumeration of all node subsets on tiny trees, including a single node, zero costs, and no flagged leaves. Overlapping repair groups break the independent-child argument.

**Follow-ups:** What if repairing an unflagged leaf is forbidden? Track whether each subtree contains any unflagged leaf. Disable the select-node option for those subtrees and retain the split option.

---

**Topic coverage** includes Java map transitions, concurrent admission, JVM profiling, Spring transactions, Hibernate natural IDs, deferred SQL checks, Kafka Connect, distributed reconciliation, signed receipts, irreversible notifications, and two coding exercises.

**Next set** will examine how to close a repair safely when some evidence expires or conflicting observations require escalation.
