# Recovering accumulated work after an outage

7 December 2026 · S50-Q01–S50-Q12

Practise each answer aloud before reading the example and verification notes. These scenarios assume Java 21, Spring Boot 3.5 with Spring Batch 5.2, Hibernate ORM 6.6, PostgreSQL 17, and Kafka 4.0 where applicable. The services are illustrative and the algorithms use pseudocode.

**1. A replay total fits in a Java long but one intermediate sum exceeds it. Where should you check the range?**

**Say aloud:** “I would first define whether the range applies to each intermediate balance or only to the published total. In a report that accepts unordered signed adjustments, an intermediate sum can exceed the range of a long even when the exact final answer fits. Math.addExact would correctly detect the intermediate overflow, but it would reject a valid report under that final-total contract. I would accumulate in BigInteger, Java's arbitrary-precision integer, and use longValueExact once at the output boundary. If that conversion fails, the report is outside the output contract and I would mark it for review. If every intermediate balance is visible or constrained independently, I would instead validate each step in its authoritative order.”

**Example:** Add `Long.MAX_VALUE`, then `8`, then `-8`. The exact total is `Long.MAX_VALUE`. Narrowing the intermediate mathematical result `Long.MAX_VALUE + 8` with `BigInteger.longValue()` would instead keep its low 64 bits, interpreted as a negative long.

**Deep dive / verification:** Bound both the number of adjustments and the length of external numeric inputs. Larger integers cost more to store and add. Test permutations of mixed-sign adjustments, each signed limit, and final totals one unit outside each limit. Keep the checked conversion ahead of publication.

**Follow-ups:** Could separate worker totals fit in longs? Only if their own intermediate totals and narrowing boundaries have guaranteed bounds. Otherwise combine wide values and narrow at the end.

**Primary reference:** [Java 21 BigInteger exact conversion](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/math/BigInteger.html#longValueExact()).

---

**2. Cancelled Java retry timers still occupy the scheduler queue. What settings and limits matter?**

**Say aloud:** “A delayed retry is an entry waiting until its scheduled time. Cancelling its future before it starts suppresses execution. By default, ScheduledThreadPoolExecutor can keep the cancelled entry in its queue until its delay passes. For our own scheduler I would enable remove-on-cancel when constructing it, then verify that the queue falls when a recovery attempt invalidates thousands of timers. There is a separate problem with live, uncancelled entries because this executor uses an unbounded delayed queue. Increasing its maximum pool size will not impose a queue limit. I would bound how many retries can be outstanding, coalesce retries for the same operation, and put durable retry times in a store if they must survive a process restart.”

**Example:** An endpoint recovers after 20,000 jobs have scheduled a retry an hour later. Cancel the obsolete futures and verify that pending queue entries fall. Also track the application registry that holds those futures.

**Deep dive / verification:** Validate cancellation with hour-long delays so no task becomes eligible during the test. Exercise cancellation concurrent with task start separately. A running retry may already have produced an effect, so keep completion idempotent. Expose queue entries and oldest live retry age as different measures.

**Follow-ups:** Does removing cancelled entries bound all scheduler memory? Live entries can still accumulate. Bound admission and clear any retained application metadata on terminal paths.

**Primary reference:** [Java 21 ScheduledThreadPoolExecutor queue and cancellation contract](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ScheduledThreadPoolExecutor.html).

---

**3. Duplicate text dominates the catch-up worker heap. When would G1 string deduplication help?**

**Say aloud:** “I would first check whether many live strings have equal text and separate backing arrays. With G1 on HotSpot Java 21, string deduplication can make these strings share backing storage while leaving their object identities intact. It can save heap when repeated values survive long enough to become candidates. It still costs CPU to identify duplicates, and it cannot remove the String objects or the records that hold them. For workers buffering too many rows, bounding the buffer tackles the entire retention problem. I would compare two runs with the same backlog and concurrency, one with deduplication enabled, and measure live heap after collection, CPU and rows processed per second before deciding whether the saving is worthwhile.”

**Example:** A replay batch retains thousands of independent decoded copies of the same warehouse name. Compare it with a batch of mostly unique identifiers, keeping row count and processing delay fixed.

**Deep dive / verification:** Inspect a representative heap and enable `-Xlog:stringdedup=info` to observe deduplication activity. Compare peak memory and throughput as well as live heap. Very short-lived duplicates might disappear before processing, and unique values can add overhead with little benefit.

**Follow-ups:** Is this equivalent to calling `intern()`? Interning returns a canonical String reference. G1 deduplication shares backing storage while distinct String references remain distinct.

**Primary reference:** [Java 21 HotSpot launcher options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html), [OpenJDK JEP 192 design](https://openjdk.org/jeps/192).

---

**4. A Spring Batch replay says it succeeded even though invalid records were filtered. How should it classify outcomes?**

**Say aloud:** “I would distinguish an intentional business exclusion from a record that failed validation. In Spring Batch a processor that returns null filters out that item so it never reaches the writer. A configured skippable exception is a different outcome and counts against the step's skip limit. If a recovered vendor feed contains both out-of-scope entries and damaged records, I would filter only the former. I would skip a known parse or validation failure only when the business accepts partial progress, and persist the rejected record's identity and reason for repair. For required data I would fail the step. When we report completion I would reconcile written, intentionally excluded, and unresolved inputs against the frozen source inventory.”

**Example:** Of 1,000 source rows, 30 are for a retired region and 4 have invalid currency fields. A permitted partial replay can report 966 written, 30 excluded, and 4 awaiting correction.

**Deep dive / verification:** Scope the skip policy to expected exception types. A database outage should fail or retry according to its own policy. Test the configured skip threshold and a restart after rollback. Give the rejection register a stable source row key so retries do not inflate unresolved counts.

**Follow-ups:** Is the reader's count always the inventory size? A read error may occur before a full item exists. Reconcile against source identities or a reliable source manifest across attempts.

**Primary reference:** [Spring Batch 5.2 item filtering](https://docs.spring.io/spring-batch/reference/5.2/processor.html), [Spring Batch 5.2 skip policy](https://docs.spring.io/spring-batch/reference/5.2/step/chunk-oriented-processing/configuring-skip.html).

---

**5. A Hibernate stateless replay updates a parent but leaves its dependent rows unchanged. Why?**

**Say aloud:** “Hibernate normally keeps managed entities in a persistence context, which is the session's tracked set of objects. It can detect changed state and propagate configured operations to related entities. Hibernate ORM 6.6 StatelessSession removes that tracking and works with explicit commands. Assigning a field does not result in a database update on its own, and updating a parent does not cascade to children. I would use the stateless API for a replay whose writes and invariants I can name explicitly. For example, replace the invoice summary and update the required line rows in the same database transaction. If the ordinary aggregate behavior is essential, I would keep the stateful path and use bounded chunks to control persistence context growth.”

**Example:** Recompute an invoice and its tax lines in a single chunk transaction. Issue the required write for each changed row, then assert the stored total equals the sum of the persisted lines.

**Deep dive / verification:** Two reads of the same row can produce separate instances in a stateless session. Establish one writer per repair key or use the normal concurrency contract. Compare replay outcomes against the stateful path for children, rollback and an overlapping online edit. Check the application's cache invalidation requirements separately.

**Follow-ups:** Does an immediate database operation imply it has committed? It issues the operation during the call. Durability still depends on the database transaction completing.

**Primary reference:** [Hibernate ORM 6.6 StatelessSession contract](https://docs.hibernate.org/orm/6.6/javadocs/org/hibernate/StatelessSession.html).

---

**6. Can a concurrent PostgreSQL materialized-view refresh prove a dashboard is caught up?**

**Say aloud:** “A materialized view stores the results of a query so reads can use those stored rows. In PostgreSQL 17 a concurrent refresh replaces the contents without locking out ordinary readers, provided the view is populated and has an eligible unique index. It still runs against the source data visible to the refresh. A replay commit that becomes visible after its snapshot can therefore be missing when the refresh completes. I would finish an explicitly bounded source generation before triggering the refresh, record which generation the result covers, and expose that coverage in the dashboard. I would allow the old report to remain readable during computation and verify freshness with source coverage and report contents as well as command success.”

**Example:** A refresh starts while a replay transaction still holds changes for generation 23. That transaction commits before the refresh command returns. The completed refresh can still reflect generation 22.

**Deep dive / verification:** The qualifying unique index uses ordinary columns, covers all rows, and cannot be partial. PostgreSQL allows one refresh at a time per view. Use an immutable generation or a transactionally matched coverage marker. Test with two connections and a controlled late commit.

**Follow-ups:** Would refreshing after generation 23 commits exclude generation 24? A later refresh can see newer commits. Apply an explicit generation predicate or isolate the generation when exact results matter.

**Primary reference:** [PostgreSQL 17 REFRESH MATERIALIZED VIEW](https://www.postgresql.org/docs/17/sql-refreshmaterializedview.html), [PostgreSQL 17 transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html).

---

**7. Two Kafka consumer groups share a principal and live fetches slow down when replay starts. Which quota is shared?**

**Say aloud:** “A consumer group coordinates which worker reads each partition. Kafka's client bandwidth quota is a different boundary. It applies to the matching authenticated user, client ID, or combination, and a quota is enforced on each broker. If the live and replay groups share the principal and both match a user quota, the replay can consume part of the same budget. I would check the effective quota and the broker's fetch throttle time before adding workers. Then I would give replay its own authenticated principal and an explicit fetch budget. That lets me control its Kafka bandwidth independently. I would also protect the shared downstream database with a separate application limit, since broker bytes do not measure database work.”

**Example:** Live and repair consume from separate groups using one service principal. Both match its 20 MiB/s quota on a given broker, so their combined fetch traffic can lead to throttling on that broker.

**Deep dive / verification:** A more specific matching rule can change which clients share a budget. Inspect the configured entity and the actual identities on both clients. Watch byte rate and throttle time by broker and quota entity while replay is active. With independent quotas, broker disk and CPU can still become shared bottlenecks.

**Follow-ups:** Will a 20 MiB/s quota cap the entire cluster at 20 MiB/s? A broker enforces its own share of the traffic, so several brokers can each serve up to their applicable rate over the quota window.

**Primary reference:** [Kafka 4.0 quota design](https://kafka.apache.org/40/design/design/#quotas), [Kafka 4.0 broker quota metrics](https://kafka.apache.org/40/operations/monitoring/).

---

**8. A partner downloaded a report before replay corrected it. How should the service publish the correction?**

**Say aloud:** “I would assign the logical report a stable ID and give each published result a revision. A revision names one immutable artifact and its source coverage so someone can reproduce what a customer downloaded. A small current-version record points to the latest published revision. I would switch that pointer only after the replacement artifact and its checks are complete. After publishing, I would notify affected partners with both revision IDs and a concise description of what changed. Consumers should deduplicate notifications by report and revision and must be able to resolve the current revision through the API. That works even when a retry sends the correction twice or older notifications arrive after a newer one.”

**Example:** Report `sales-west-1207` moves from revision 4 to 5 after 86 late transactions. The audit record links the two versions and records the source range that changed.

**Deep dive / verification:** Use conditional publication so an older repair cannot overwrite a newer pointer. Persist notification intent in the same transaction as the pointer update, then deliver it with retry. Verify missing artifacts, duplicate messages, out-of-order delivery and partner access to the approved historical versions. Storage and retention grow with revision count.

**Follow-ups:** How do you avoid notifying partners of an invisible revision? Emit from committed publication state, and test the crash between committing that state and sending the message.

---

**9. An authenticated webhook was queued during an outage. Should the worker verify its delivery timestamp days later?**

**Say aloud:** “I would treat the webhook signature as a check at the HTTP ingress. It authenticates the raw body and, with a signed delivery timestamp, limits how old an incoming request can be. The receiver should verify those checks before accepting the request and acknowledge it only after acceptance is durable. A worker processing that accepted event days later uses a trusted internal queue record and checks its own business rules for whether the event is still actionable. It should not apply the original ingress freshness window to internal processing. If the sender retries the HTTP delivery, I would verify the new attempt at ingress and use the authenticated event identity to avoid repeating the side effect.”

**Example:** A signed payment notification is accepted within the configured freshness window on Monday. Database work resumes on Wednesday. The worker can act on Monday's trusted record after confirming the payment has not already been reconciled.

**Deep dive / verification:** Protect the handoff so only the verified ingress can submit accepted records. Deduplicate in the scope of the source and account, and retain that identity through the retry horizon. Verify late original deliveries, sender retries, duplicate internal work and a crash after durable acceptance. Preserve a separate business deadline for actions that become invalid with age.

**Follow-ups:** Does a fresh signature identify a new event? It identifies an authenticated delivery attempt. A sender can sign each retry with a fresh timestamp while the event ID stays the same.

**Primary reference:** [Stripe webhook verification, retries, and duplicate handling](https://docs.stripe.com/webhooks#prevent-replay-attacks).

---

**10. How much catch-up capacity can you promise while live traffic is still arriving?**

**Say aloud:** “I would measure arrivals and completions in units that represent the shared bottleneck, such as write operations per second at the database. If the total available capacity is twelve hundred writes per second and live demand is nine hundred, three hundred is the theoretical surplus before safety margin. At a planned replay rate of two hundred writes per second, a backlog of one hundred and eighty thousand writes takes roughly fifteen minutes under steady conditions. I would keep live work within its latency objective by reducing the replay budget when write latency or live queue age rises. I would report the remaining backlog and a refreshed estimate because workload mix, failures and a live traffic spike can make the original estimate obsolete.”

**Example:** At 200 replay writes per second, 180,000 writes need 900 seconds. If live traffic rises to 1,100 writes per second, that replay allocation exceeds the 1,200 total even before reserve.

**Deep dive / verification:** Convert retries and fanout to the same units and identify every shared bottleneck. Compare bytes, I/O and lock time if equal write counts hide unequal costs. Verify rate changes, backlog age, large batches and fairness across customers under a representative live traffic mix.

**Follow-ups:** When is there no finite recovery estimate? If sustained available replay capacity is zero, or new eligible backlog arrives as fast as it is drained, the backlog cannot converge under that plan.

---

**11. Find the minimum replay rate for a fixed deadline**

There are `n` discrete slots. At the start of slot `i`, `jobs[i]` new unit jobs become eligible. A worker can finish up to `rate` unit jobs per slot, can carry jobs to later slots, and must finish them all by the end of the last slot. Determine the smallest constant integer rate.

**Say aloud:** “I would look at every suffix, meaning a slot and all slots after it. Jobs that arrive in that suffix cannot use earlier slots, so its job count divided by its slot count, rounded up, is a necessary rate. I take the largest of those bounds. It is also sufficient. Imagine assigning jobs backward by release time, using any unused capacity at or after their release. When I add a release cohort, all jobs placed so far are within that same suffix. Its bound guarantees enough room for the new cohort too. The scan therefore replaces trying many candidate rates. I would use a wide total and compute ceiling division without adding the divisor to the numerator.”

**Example:** For `[5, 0, 4]`, the overall average suggests a rate of 3. The last slot alone requires 4. At rate 4, process 4, then 1, then 4.

```text
remaining = rate = 0
for i from n - 1 down to 0:
    remaining += jobs[i]
    slots = n - i
    needed = remaining // slots
    if remaining % slots != 0:
        needed += 1
    rate = max(rate, needed)
return rate
```

**Deep dive / verification:** The scan uses `O(n)` time and `O(1)` auxiliary space with fixed-width counts. Assume the total fits the chosen type. The empty schedule needs zero and negative counts are invalid. For small cases, find the minimum by trying rates and simulating the queue forward, including a spike in the last slot.

**Follow-ups:** What changes if each job has its own deadline? Suffix volume alone becomes insufficient. Check feasibility with a schedule that prioritizes the earliest deadlines among currently eligible unit jobs.

---

**12. Group dirty reports using the fewest adjacent swaps**

An ordered list marks each report clean or dirty. An adjacent swap exchanges neighboring reports at unit cost. Find the minimum swaps to place all dirty reports in any single contiguous block.

**Say aloud:** “I would collect the sorted positions of the dirty reports. An optimal move can preserve their relative order, because dirty reports are interchangeable and crossing two of them does not help. If the final block starts at position s, dirty report i moves to s plus i, counting from zero. I subtract i from each original position, and the total swaps now equal the sum of distances from those adjusted positions to s. Any median minimizes the sum of absolute distances, because moving toward the middle helps at least as many terms as it hurts. The adjusted sequence is already sorted, so I can pick its median directly and sum the distances in one pass.”

**Example:** Dirty positions are `[0, 3, 5]`. Adjusted positions are `[0, 2, 3]`. Start the block at 2 and move to `[2, 3, 4]` using three swaps.

```text
p = positions of dirty reports
k = length(p)
if k == 0:
    return 0
mid = k // 2
start = p[mid] - mid
swaps = 0
for i from 0 to k - 1:
    target = start + i
    swaps += abs(p[i] - target)
return swaps
```

**Deep dive / verification:** With order preserved, the distance sum is a lower bound and can be attained using only dirty–clean swaps. Move reports that need to go left in left-to-right order and those that need to go right in right-to-left order. The adjusted positions lie in the feasible start interval `[0, n - k]`. The scan takes `O(n)` time and `O(k)` extra space. Use a wide swap total. Check short arrays by breadth-first enumeration of adjacent swaps.

**Follow-ups:** How could you avoid storing positions? On a rereadable input, count dirty reports, find the adjusted median in a second pass, and compute the distances in a third pass using constant extra space.

---

**Topic coverage:** Java numeric boundaries, retry timers, G1 heap use, Spring Batch, Hibernate, PostgreSQL, Kafka, report correction, authenticated webhook delivery, capacity planning, and two replay scheduling algorithms.

**Next set:** Practise reconciling cross-service side effects after partial repair, including mismatched downstream versions and customer notifications that cannot be retracted.
