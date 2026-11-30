# Set 43 — Event-time completeness and safe replay

27 November 2026 · S43-Q01–S43-Q12

Use Java 21, Kafka 4.0, Flink 2.1, Spring Batch 5.2, and PostgreSQL 17 where named. Event time is when a business event happened. Replay means processing a chosen historical input again. The examples are illustrative, and the two coding questions use pseudocode.

**1. A delayed event's payload says 09:00, but Kafka finds it under 11:00. How would you select input for a 09:00 repair?**

**Say aloud:** “I would ask which clock each timestamp represents. Kafka’s record timestamp can be producer-supplied CreateTime or broker LogAppendTime, depending on the topic. The device’s measurement time could be a separate field. Kafka’s offsetsForTimes finds the earliest offset whose record timestamp is at or after the requested time in each partition. It cannot look inside the payload. If the event can be uploaded two hours late, I need a scan that includes that arrival, then I filter by the validated measurement time. I would bound the scan with an evidenced delay contract, an index on event time, or a retained archive. I would also avoid treating an offset found for the end time as a sound stop when record timestamps may arrive out of order.”

**Example:** Repair event time from 09:00 inclusive to 09:05 exclusive. A measurement at 09:02 appended at 11:00 belongs in the repair even if the topic uses broker append time.

**Deep dive / verification:** A delay-based scan needs explicit bounds on clock error and arrival delay, including every relevant partition. Wider scans cost more broker I/O. Test appends before the target, exactly at its end, and hours later. Compare selected event IDs with a fixture containing the full input.

**Follow-ups:** What if offsetsForTimes returns null? It found no qualifying record timestamp for that partition. Payload-time completeness still depends on the input contract.

**Primary references:** [Kafka 4.0 topic timestamp settings](https://kafka.apache.org/40/configuration/topic-level-configs/#message.timestamp.type) and [KafkaConsumer timestamp lookup](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html).

---

**2. A replay captured offset 107 as its end, but a committed-only consumer waits at 101. What boundary should it capture?**

**Say aloud:** “I would capture the exclusive end using a consumer configured for the same isolation level as the replay. With read committed, Kafka’s endOffsets returns the last stable offset. An earlier open transaction can hold that boundary behind the high watermark, which tracks replicated progress. I record the start and stable exclusive end for each partition, read within those ranges, and track durable processing separately from consumer position. A poll can cross the saved end if new records become readable, so I filter that batch by offset. I also expect gaps from control records or aborted transactions. Completion means the reader has traversed the saved range and all delivered records below its end are accounted for. Counting offset numbers would give the wrong result.”

**Example:** Partition 0 has an open transaction beginning at offset 101 and a high watermark of 107. A stable end of 101 makes the captured range end before 101. A later commit does not expand that run.

**Deep dive / verification:** Record topic identity, partition set, and ranges. A vector of ends is a set of per-partition bounds. If the business needs one consistent source cut, capture a source barrier with that contract. If retention removed required input, fail the run instead of silently resetting its start. A compacted topic can also remove old values inside a valid offset range. Use a retained history if the job needs every version. Test empty polls, aborts, and a batch straddling the saved end.

**Follow-ups:** Does subtracting the start from the end give the delivered count? It gives an offset span. Kafka may skip offsets that have no deliverable record.

**Primary references:** [Kafka 4.0 consumer isolation, offsets, and position](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html) and [Kafka log compaction](https://kafka.apache.org/40/design/design/#log-compaction).

---

**3. A quiet input partition delays all downstream windows. What does marking it idle actually buy you?**

**Say aloud:** “A watermark is an estimate of how far event time has progressed. A Flink operator normally takes the minimum across its active inputs, so a quiet partition can hold everyone back. Marking that input idle excludes it from the active minimum and lets healthy inputs advance. I would use a timeout informed by normal interarrival gaps and monitor both idle duration and what happens on resumption. Silence can also mean a stalled producer, so I would keep source health separate from the event-time decision. If the partition returns with older events, some may fall behind progress already published. For a corrective report I would preserve those events and reconcile them. For provisional analytics I might accept explicitly measured incompleteness in exchange for lower latency.”

**Example:** Input A advances through 12:08 while B stays at 12:00. Excluding idle B lets A drive progress. A resumed B record at 12:03 may then require late-data handling.

**Deep dive / verification:** If every input is quiet, excluding them does not provide new event-time evidence. Test a genuinely quiet input and a stalled input that resumes with a backlog. Compare emission latency and how many resumed events require correction.

**Follow-ups:** How does watermark alignment differ? It can slow a fast input to limit drift and buffered state when another active input is slower. Idleness allows progress past an inactive input.

**Primary reference:** [Flink 2.1 watermark generation, idleness, and alignment](https://nightlies.apache.org/flink/flink-docs-release-2.1/docs/dev/datastream/event-time/generating_watermarks/).

---

**4. A receipt can match a scan up to 30 seconds later. When is it safe to evict an unmatched receipt?**

**Say aloud:** “An interval join matches two records when their key agrees and their event timestamps fall within a defined distance. For a receipt at time t, suppose a matching scan may occur anywhere from t through t plus thirty seconds, including both endpoints. I can retire the receipt for live matching when the scan side has ruled out any more eligible timestamps through that upper endpoint. A receipt-side clock or the time spent in memory says little about scans still in flight. If my watermark is only a forecast, eviction is safe within the declared late-data policy. I would keep a correction path for scans arriving after that policy allows and measure state growth while one side stalls. I would test a scan exactly at the upper endpoint.”

**Example:** A receipt at 10:00:00 can match a scan at 10:00:30. In this design a scan frontier through 10:00:29 still leaves work possible. A frontier through 10:00:30 permits eviction only if later scans at or before that time are excluded from live matching.

**Deep dive / verification:** The retention rule also applies in reverse. A scan at s still needs any receipt in the closed interval from s minus 30 seconds through s. A combined minimum frontier is conservative when separate frontiers are unavailable. A stalled input requires a state budget, admission control, or a documented loss-and-repair policy.

**Follow-ups:** Why avoid a simple 30-second wall-clock TTL? It bounds memory but can discard valid candidates during a pause or backlog.

**Primary reference:** [Flink 2.1 interval joins and time attributes](https://nightlies.apache.org/flink/flink-docs-release-2.1/docs/dev/table/sql/queries/joins/#interval-joins).

---

**5. Every Kafka partition reports zero lag, but a device report is missing one measurement. How can you detect it?**

**Say aloud:** “Consumer lag describes how far a reader is behind the data that reached the broker. A measurement missing before publication creates no broker backlog. If the producer protocol can support it, I give each source generation a stable identity and each recorded event a contiguous sequence within that generation. A missing sequence between two observed values signals a gap. To detect a missing tail, I also need a trustworthy source seal or another independently recorded expected final sequence. The receiver can request retransmission while the source still retains those events and mark the report incomplete if it cannot close the gap. I would test a lost middle event, a lost final event, and a reboot that starts numbering again.”

**Example:**

```text
Expected generation g7: sequences 1–4, sealed at 4
Received: 1, 2, 4          → gap at 3
Received: 1, 2, 3          → missing tail at 4, detectable with the seal
Received generation g8: 1  → separate source generation
```

**Deep dive / verification:** The producer must allocate sequences atomically with durable capture, or define what an unused number means. Otherwise a gap can identify reservation failure instead of a missing measurement. Retain compact received ranges and cap state by active source, age, or a backpressure policy. Distinguish expected, missing, known-lost, and unknown.

**Follow-ups:** What does a seal prove if it is emitted by the same device? It proves the range the device attests to, subject to that protocol’s integrity. It does not establish that an unrecorded real-world measurement ever occurred.

**Primary reference:** [KafkaConsumer currentLag and consumer positions](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html). The sealed source sequence is the application protocol assumed here.

---

**6. A late correction arrives before the original aggregate at a subscriber. How should the subscriber apply it?**

**Say aloud:** “I would publish a complete replacement with a monotonically ordered revision for each aggregate key. The key includes the tenant, the metric, and the window. On the subscriber, a single conditional database write replaces the value only if the incoming revision is newer. If revision four arrives before three, four remains visible, and a retry of four has no additional effect. This works because each message carries the full value. A message containing only a delta would require a different contract, such as contiguous revisions and gap recovery. I would also ensure that equal revisions always refer to the same payload and that a recomputation uses the same revision authority as live processing. I would test both delivery orders and two concurrent writers.”

**Example:** Revision 3 says 102 and revision 4 says 97. The subscriber receiving 4, 3, 4 ends at revision 4 with value 97. Preserve a revisioned deletion marker if a later revision can remove the aggregate.

**Deep dive / verification:** A PostgreSQL conditional upsert can compare an existing revision against the incoming row within the statement. Independently validate mismatched payloads for the same revision. Complete replacements use more bandwidth than deltas, and this projection may intentionally skip intermediate revisions.

**Follow-ups:** Can an audit consumer use the same rule? It can use it to build a latest-state view. An audit trail that promises every revision needs separate durable history and gap detection.

**Primary reference:** [PostgreSQL 17 conditional ON CONFLICT DO UPDATE](https://www.postgresql.org/docs/17/sql-insert.html).

---

**7. Spring Batch restarts a failed repair from item one after an operator changes the launch timestamp. Why?**

**Say aloud:** “Spring Batch calls the logical run a JobInstance. The job name and its identifying parameters determine that instance. A JobExecution is one attempt. If the launch timestamp is identifying and I change it, I create another instance that does not inherit the old restart context. I would identify the run by the immutable input manifest and the repair generation. A support ticket or launch timestamp can be non-identifying if it does not change the work. Then a restart of the failed instance can resume from saved progress when the reader and writer are configured for restart. I would compare the first item read after failure, and verify that a deliberately different manifest starts a separate run. Remote side effects still need their own recovery contract.”

**Example:** Manifest M7 and generation 2 stay identifying across attempts. Support ticket T19 changes to T20 without changing which input is read or which output revision is generated.

**Deep dive / verification:** A checkpoint is saved progress. Its meaning depends on stable input ordering and a reader that restores it correctly. Different instances can overlap, so reserve the target range or use isolated outputs if overlap would corrupt results. Test failed, already-completed, and competing launches.

**Follow-ups:** Can I change input ordering on restart while keeping the same instance? A positional checkpoint could then skip or repeat records. Use a stable input contract or explicitly start a new isolated run.

**Primary references:** [Spring Batch 5.2 domain model](https://docs.spring.io/spring-batch/reference/5.2/domain.html) and [restartability](https://docs.spring.io/spring-batch/reference/5.2/job/configuring.html).

---

**8. A replay restores a customer row that the live system had already suppressed. Where should the replay enforce that decision?**

**Say aloud:** “A historical input explains what the system used to know. Whether I can publish that row today is a separate decision. Suppose our policy says that a suppressed subject must stay absent from rebuilt customer views. I would require the rebuild to use a trusted suppression registry, with stable subject identifiers that match the archived records. I would apply the decision before any user-visible publication and restrict access to staging data too. To handle suppressions added during the rebuild, I would gate activation on the required registry revision, then ensure later suppressions reach the active output. If the registry is unavailable or its completeness is unknown, publication stays blocked. I would test suppression before the run, during processing, and immediately around activation.”

**Example:** Run R8 stages customer C4 with registry revision 70. Revision 71 suppresses C4 before activation. The candidate output must incorporate revision 71, including any necessary removal, before activation is allowed.

**Deep dive / verification:** If current policy requires suppression to serialize with activation, a stale check followed by an unrelated publish call leaves a race. Use an activation boundary that compares the registry revision and enables the prepared generation atomically, or enforce suppression at the serving boundary. Define protection for logs, other outputs, and downstream copies. Verify the activation interleaving with deterministic barriers.

**Follow-ups:** Can a missing suppression entry mean permission to publish? Only if a trusted registry is complete under the stated policy and the subject was resolved correctly. Treat unknown coverage or unresolved identity explicitly.

---

**9. A correction reached the search index, failed in the dashboard, and timed out in exports. What should a retry resume?**

**Say aloud:** “I would keep a durable delivery record for each destination and correction revision. Search acknowledged revision eight, so its work is complete. The dashboard explicitly rejected the request, so I can handle that failure according to the reason. The export timed out, so I mark its outcome unknown and query by the original operation ID when the service supports it. If the operation is confirmed absent, or the receiver durably deduplicates by ID, I can submit the same correction again. I would derive the overall status from the required destination records and expose which ones are lagging. A single success flag hides partial work. I would test a crash after remote success and before recording acknowledgement to see what the restart actually does.”

**Example:**

```text
Correction C8
Search     → confirmed applied
Dashboard  → rejected, retry after the destination recovers
Exports    → outcome unknown, resolve under operation ID C8:exports
```

**Deep dive / verification:** Create the expected destination work durably with the correction or derive it reproducibly from a versioned plan. A stable ID is useful only if the destination implements a matching lookup or deduplication contract. Where neither is possible, reconcile from observable effects or escalate rather than automatically repeating an irreversible action. Simulate delayed acknowledgements and expiry of destination deduplication records.

**Follow-ups:** What if users need all views to switch together? Independent services cannot promise simultaneous visibility merely by tracking acknowledgements. Stage a generation behind a shared activation point where readers can honor it, or expose partial availability as part of the contract.

---

**10. A replay has its own Kafka consumer group, yet it pushes live requests over their latency target. Which shared limits matter?**

**Say aloud:** “A consumer group provides separate membership and progress tracking. A new group can still read from the same brokers and write to the same database as live processing. I would give the replay a distinguishable identity so we can set a separate Kafka fetch quota where appropriate. I would also cap worker concurrency and destination write rate, because a broker limit does not reserve database connections or protect disk caches. I would increase the rate gradually while watching live fetch latency, destination pool wait, and replay lag. I would define when the replay slows or pauses and estimate whether it can finish before the required data expires. If the live latency requirement needs stronger isolation, use dedicated infrastructure and account for the replication or copying cost.”

**Example:** An illustrative replay budget of 5 MiB/s of fetch traffic still permits a large write fan-out. Bound outstanding destination writes separately, and reduce the replay rate when live database acquisition time rises.

**Deep dive / verification:** Kafka quotas apply at the broker to the configured identity grouping. A per-broker rate is not necessarily a fleet-wide cap. Measure with hot partitions concentrated on one broker and again after redistribution. A pause can preserve service latency while consuming the replay’s retention margin.

**Follow-ups:** Why monitor deadline and retention together? A replay can be healthy at its current rate yet still lose its oldest required input before finishing. That outcome calls for a protected archive or a changed execution plan.

**Primary reference:** [Kafka 4.0 quota design and identity grouping](https://kafka.apache.org/40/design/design/#quotas).

---

**11. Given two sorted timestamp arrays, how do you emit every eligible pair without scanning all combinations?**

**Say aloud:** “I would use two moving boundaries in the scan array. Assume there is one join key, both arrays are sorted, and a receipt at t matches scans from t through t plus a nonnegative tolerance. For each receipt I advance the lower boundary past scans older than t. I keep the upper boundary at least as far right and advance it past every scan within the upper time bound. Then I emit all scan indices in that slice. Both bounds only move forward because the receipts are sorted, so the search takes linear time plus the number of emitted matches. Matching by index preserves duplicate timestamps. I would compare the algorithm against a nested loop on small inputs with tied timestamps and exact endpoints.”

**Example:**

```text
Receipts = [10, 12], scans = [9, 10, 10, 13, 15], tolerance = 3
Receipt index 0 joins scan indices 1, 2, 3.
Receipt index 1 joins scan indices 3, 4.

lo = hi = 0
for each receipt index i in ascending order:
    t = receipts[i]
    while lo < scans.length and scans[lo] < t: advance lo
    hi = max(hi, lo)
    while hi < scans.length and scans[hi] <= t + tolerance: advance hi
    emit (i, j) for each scan index j in [lo, hi)
```

**Deep dive / verification:** With m receipts, n scans and z output pairs, the cost is O(m + n + z) time and O(1) working space if output is streamed. Assume nonnegative elapsed ticks and that each upper bound fits in a signed Java long, or validate the arithmetic first. Empty arrays yield no pairs. Dense overlap can make z equal to m times n.

**Follow-ups:** What if only the total count matters? Add the length of each slice, hi minus lo, using a sufficiently wide accumulator. This removes the per-pair emission work.

---

**12. A late event bridges two sessions. How can a Java service maintain the correct sessions online?**

**Say aloud:** “I define a session by a gap rule. Adjacent events in timestamp order belong together when their separation is at most G. I maintain one ordered map per key, with the first timestamp of each session mapped to its last. When a timestamp arrives, I find the session at or before it and the next session after it. If the point is already inside the first session, the boundaries stay the same. Otherwise I check its distance to each neighboring boundary and merge with whichever neighbors qualify. A bridge can remove both old entries and replace them with one. I would use a TreeMap under one owner per key, and compare each incremental result with a fresh sorted scan after randomized insertions.”

**Example:**

```text
Session gap G = 5 ticks.
Existing sessions: [10, 13] and [22, 24].
Late timestamp 18 bridges both: 18 − 13 = 5 and 22 − 18 = 4.
Resulting session: [10, 24].

left = floorEntry(t)
if left exists and t <= left.end: return
right = higherEntry(t)
start = end = t
if left exists and t - left.end <= G:
    start = left.start
    remove left
if right exists and right.start - t <= G:
    end = right.end
    remove right
put start → end
```

**Deep dive / verification:** A single insertion can merge at most its immediate neighbors because all pre-existing neighboring sessions were separated by more than G. TreeMap neighbor searches and updates take O(log(s + 1)) per insertion for s stored sessions under its balanced-tree implementation. Space for boundaries is O(s). Assume nonnegative ticks so ordered subtraction fits in a Java long. Test empty state, equal timestamps, points inside a session, and gaps of G and G plus one.

**Follow-ups:** What changes if sessions are already visible to subscribers? Publish a revision or explicit retractions for obsolete sessions. If aggregate counts are also stored, separately define duplicate event identity, since equal timestamps can belong to distinct events.

**Primary references:** [Java 21 NavigableMap neighbors](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/NavigableMap.html) and [TreeMap](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/TreeMap.html).

---

# Coverage and next set

This set covers timestamp provenance, transaction-visible replay bounds, idle inputs, interval joins, source completeness, correction revisions, Spring Batch restart identity, replay publication controls, destination recovery, load isolation, and two event-time coding exercises.

The next set will build on these contracts with Java concurrency for draining work under a deadline, ownership transfer, and evidence that a worker has safely stopped.
