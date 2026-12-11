**Set 54 · 9 December 2026 · S54-Q01–S54-Q12**

Assume Java 21 on HotSpot, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, and the Kafka 4.0 Java client. The scenarios are illustrative. The goal is to let customers reconcile corrected decisions months later and understand which evidence is still available.

**1. Why does takeWhile omit an eligible entry from the middle of a reconciliation history?**

**Say aloud:** “An encounter order is the order in which a stream presents its elements, such as the index order of a list. On an ordered stream, takeWhile returns the longest sequence starting at the first element for which the predicate stays true. It stops at the first failure, so a later eligible entry can be absent. I would use filter when each entry is eligible independently. I would use takeWhile for a genuine boundary, such as reading rows before a cutoff when the input is already sorted by timestamp. I would document that ordering contract and test a qualifying record after a nonqualifying one. I would keep the traversal sequential unless measurements justify the coordination cost of finding the correct prefix in parallel.”

**Example:** For revisions with evidence states `LIVE, EXPIRED, LIVE`, taking while live returns the first revision. Filtering for live evidence returns the first and third.

**Deep dive / verification:** With a sequential list and full result consumption, a prefix of length k needs at most k+1 predicate evaluations, bounded by n. A full filter examines all n elements. Test empty input and equality at the exact cutoff. Keep predicates free of side effects.

**Follow-ups:** What if the stream is unordered? When some elements match and others fail, takeWhile may return any subset of the matches, including an empty result. Use filter for complete membership.

**Primary reference** [Java 21 Stream.takeWhile](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Stream.html#takeWhile(java.util.function.Predicate)).

---

**2. A reusable FutureTask finishes a reconciliation pass, yet get still blocks. What completed?**

**Say aloud:** “A FutureTask normally runs a computation once and records a terminal outcome that callers can retrieve with get. Its protected runAndReset method serves a different lifecycle. A successful pass executes the computation without storing a result or completing the future, leaving the task eligible to run again. A caller that waits on get is waiting for a terminal state instead of the next periodic result. I would give callers a separate per-run result or durable run record, and use the task handle for scheduling and cancellation. I would also decide explicitly whether a failed pass stops the schedule or becomes a reported run failure followed by another attempt. That choice determines which failures operators will see.”

**Example:** A subclass uses `runAndReset()` for two passes. The recorded pass count can be two while `isDone()` is still false. A separate result keyed by pass ID can expose both outcomes.

**Deep dive / verification:** Use a timed get after a successful reset and assert that it times out. Exercise a callable exception and cancellation, both of which can prevent reset. If periodic work is enough, use the scheduler's periodic API. A repeating task scheduled with `scheduleAtFixedRate` suppresses later executions if an execution throws.

**Follow-ups:** Can a cancelling caller infer that the current pass stopped writing? Cancellation is a future state. A running pass may still need to cooperate with interruption, and already committed writes need their own recovery contract.

**Primary references** [Java 21 FutureTask.runAndReset](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/FutureTask.html#runAndReset()) and [Java 21 ScheduledExecutorService](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ScheduledExecutorService.html).

---

**3. How would you preserve JVM evidence when the archive worker exhausts its Java heap?**

**Say aloud:** “A heap dump records Java objects and their relationships so I can investigate what held memory live. For a repeatable Java heap exhaustion in HotSpot, I would enable automatic heap dumping and set a writable destination on a volume with its own capacity budget. I would reserve access for responders because live objects may contain customer data. Then I would induce the failure in a disposable worker and check that a complete dump lands where expected. The dump shows object retention at one instant, so I would compare it with memory and allocation trends. I would also distinguish Java heap exhaustion from an operating-system kill. A process killed outside the JVM may never have an opportunity to produce a dump.”

**Example:** Use `-XX:+HeapDumpOnOutOfMemoryError` with `-XX:HeapDumpPath=/restricted/dumps/worker-17`, where that path is an existing directory for this worker instance. HotSpot writes its default process-ID-based filename there. Allocate a fresh directory on restart if process IDs can repeat.

**Deep dive / verification:** Test the real worker permissions, an unavailable destination, and the space needed for a representative dump. A retained-object path is a chain of references from a live root to an object. Inspect those paths to separate a cache retaining objects from a short-lived allocation spike. Keep dumps out of routine build artifacts and apply an explicit expiry.

**Follow-ups:** What would you collect if a dump is too expensive? A class histogram can narrow the search by counts and bytes. It lacks the object-reference paths needed to explain ownership.

**Primary reference** [Java 21 HotSpot options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html#advanced-serviceability-options-for-java).

---

**4. Why did a Spring Boot production override drop a default evidence category?**

**Say aloud:** “Configuration binding turns properties into a typed Java object. In Spring Boot, when a higher-priority source supplies a list, the binder takes that list as a replacement for the lower-priority list. Adding one item in a production profile can therefore remove all the defaults. I would first decide whether the configuration represents a complete ordered policy or individually named categories. For a complete policy, I would provide the full production list and validate required entries at startup. For independently overridable categories, I would use stable category IDs as map keys and specify order separately if the business rule needs it. In either case, I would test what the application actually binds with the real profile and override sources.”

**Example:** Default categories are `[decision, receipt]`. The production profile provides `[export]`. The bound list has only `export`. A complete list or a map with a separate order contract can express the intended three categories.

**Deep dive / verification:** Boot can combine map properties from multiple sources, with higher priority deciding a conflicting property. For objects under a key, test partial field overrides and confirm the resulting object satisfies policy. Require an explicit setting for disabling an entry when lower-priority values can still contribute fields.

**Follow-ups:** Would startup validation on list size catch this? It can detect some mistakes. Validate stable required IDs and reject duplicates too, since another category can accidentally fill the count.

**Primary reference** [Spring Boot 3.5 complex type merging](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html#features.external-config.typesafe-configuration-properties.merging-complex-types).

---

**5. Why does a Hibernate archive read fetch a missing association despite FetchType.LAZY?**

**Say aloud:** “A foreign key links one row to another, and a database constraint can ensure the target exists. Suppose an older archive stores an evidence ID without that constraint. Hibernate's NotFound annotation tells it how to handle a reference to a missing row. With IGNORE, Hibernate treats the association as null. With EXCEPTION, it raises a fetch error. Hibernate fetches annotated to-one associations eagerly even when the mapping requests lazy loading, because it must resolve the reference. I would preserve the raw reference in the archive read model and expose a distinct availability state so that a missing legacy target cannot be mistaken for evidence never having existed. Then I would measure the generated SQL before changing the mapping.”

**Example:** Revision 12 references evidence row 73, but row 73 is gone. An ignored association loads as null. A projection with the raw ID and recorded availability distinguishes it from revision 13, which never had an attachment.

**Deep dive / verification:** Hibernate-specific behavior covers annotated many-to-one and one-to-one mappings. Test a valid target, an absent ID, and a non-null broken ID in a fresh persistence context. Check query counts for a page of decisions. A plain null alone cannot explain why evidence is missing.

**Follow-ups:** Would switching to another Hibernate fetch strategy fix the historical ambiguity? Fetch strategy controls loading. Preserve explicit evidence lifecycle metadata or repair the schema to carry the reason.

**Primary reference** [Hibernate ORM 6.6 NotFound](https://docs.hibernate.org/orm/6.6/userguide/html_single/Hibernate_User_Guide.html#associations-not-found).

---

**6. How can PostgreSQL show the gaps in several overlapping evidence coverage windows?**

**Say aloud:** “A range represents one continuous interval. A PostgreSQL multirange can represent several disjoint intervals, so it can preserve holes in the evidence we have. I would aggregate trusted coverage windows with range_agg, which computes their union, and subtract that union from the requested window. I would use half-open intervals, including the start and excluding the end. Adjacent coverage then joins without counting a shared boundary twice. The result tells me which periods need evidence. I would keep a separate status for an unavailable inventory, because an empty trusted result after a successful query and a failed lookup need different responses. Finally, I would keep the individual window records for provenance, since the union loses information about who supplied each interval.”

**Example:** With required range `[1,10)` and confirmed inputs `[1,4)`, `[3,5)`, and `[7,10)`, the missing multirange is `{[5,7)}`.

```sql
SELECT '{[1,10)}'::int4multirange
     - coalesce(
         range_agg(covered),
         '{}'::int4multirange
       ) AS gaps
FROM confirmed_windows;
```

**Deep dive / verification:** Use `tstzrange` for real timestamp windows. Apply case and evidence eligibility filters before aggregation. Check adjacent ranges, nested ranges, all-null input, and zero rows. An aggregate over zero rows returns null, so coalesce only after a successful query. Timestamp coverage establishes a claim about time and still depends on which events each source was required to capture.

**Follow-ups:** Why avoid taking just the minimum start and maximum end? Those endpoints describe the outside boundary. The multirange keeps any gaps inside it.

**Primary references** [PostgreSQL 17 aggregates](https://www.postgresql.org/docs/17/functions-aggregate.html) and [PostgreSQL 17 range operators](https://www.postgresql.org/docs/17/functions-range.html).

---

**7. When can a Kafka reconciliation consumer commit the offsets from nextOffsets?**

**Say aloud:** “A Kafka offset is a position within a partition. The committed offset is where a group resumes. In the Kafka 4.0 Java client, a poll can report next offsets and metadata for partitions whose consumer position advanced. That position tells me what the client traversed. Before committing it, I would make sure every returned record before it is durably handled for that partition and that any work from earlier polls is also complete. With parallel writes, I would advance only to the first unfinished record even if newer records already succeeded. I would preserve the leader epoch metadata when available and test a restart between writing the output and committing. A duplicate from that gap needs to be harmless.”

**Example:** Partition A yields offsets 10 and 13 and reports next offset 15. If 10 succeeded but 13 is unfinished, resume at 13. Once both are durable and no older work is outstanding, the poll-supplied 15 is eligible.

**Deep dive / verification:** The leader epoch is a version of partition leadership. Use next-offset metadata after exhausting the partition's work from that poll. Check sparse offsets and one partition making progress while another remains blocked. If a poll has position updates without returned data, ensure there is no unfinished earlier work before using them. Automatic offset commit should be disabled in this design.

**Follow-ups:** Does a successful commit make an external database write exactly once? The write and the Kafka commit are separate. Use an idempotent sink or own the result and its checkpoint in one atomic storage boundary.

**Primary references** [Kafka 4.0 ConsumerRecords.nextOffsets](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/ConsumerRecords.html#nextOffsets()) and [Kafka 4.0 KafkaConsumer](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html).

---

**8. How would you keep a self-service comparison stable while a new correction arrives?**

**Say aloud:** “I would make the comparison name the two exact decision revisions and the version of the rules used to compare them. The first response would provide that comparison identity and a cursor, meaning a token that identifies where the next page starts. Every later page would read the same immutable input or the same materialized comparison. If a new correction arrives, I would offer a newer comparison without letting an ongoing export silently switch versions. I would also define how long comparison state survives and what happens when it expires. A small comparison can be computed on demand. A large repeated comparison may justify storing the result, with a storage budget and an explicit lifecycle.”

**Example:** An operator compares revisions 7 and 9 with comparison rules v2. Revision 10 appears after page one. Page two still compares 7 and 9, and the screen offers a link to start a new comparison against 10.

**Deep dive / verification:** Use a deterministic sort with a unique tie-breaker, and bind the cursor to the comparison and its scope. Recheck access and evidence availability on each read. Test a correction between pages, ties at the page boundary, and expiry halfway through an export. If permitted evidence changes, return an explicit restart or partial outcome according to the contract.

**Follow-ups:** Could a long-lived database transaction provide stable pages? It can hold a snapshot for one bounded operation. Across human-paced requests it consumes resources and complicates recovery. Persist a versioned comparison identity.

---

**9. What may a self-service page reveal about a restricted or expired evidence item?**

**Say aloud:** “I would define permission to see the decision, permission to know an evidence item exists, and permission to read the item as distinct policy decisions. The product can explain a decision using an approved summary while withholding facts that would disclose restricted evidence. I would apply the same rules to counts, filters, downloads, and status messages as to the individual item view. Otherwise those fields can reveal an item that the page hides. I would build the caller's visible result on the server and check access again at download time. Operators investigating a case may need a richer inventory. I would give that view its own authorization, record access, and keep it out of the normal customer response.”

**Example:** A customer can see the correction reason. The restricted evidence category is absent from the customer inventory and its count. An authorized reviewer sees the category and whether the underlying material has expired.

**Deep dive / verification:** Use synthetic cases that differ only by the presence of a restricted item. Compare observable results for an unauthorized caller, including counts and export metadata. Recheck after permission revocation. Define any intentionally shared availability indicator in policy so it discloses only approved facts.

**Follow-ups:** Can the response send all evidence metadata to the browser and hide rows with CSS? The metadata already reached the caller. Shape the serialized response inside the authorized server boundary.

---

**10. Which historical artifacts should survive when raw evidence reaches its expiry?**

**Say aloud:** “I would start by writing the questions the service promises to answer later. Explaining a decision, verifying the bytes of a separately supplied attachment, and reproducing an earlier calculation all require different inputs. For an explanation, I would keep the approved reason, decision revision, comparison rule version, and a minimal record of which evidence categories contributed. If exact recomputation is required for a defined period, I would also keep the precise inputs and execution dependencies for that period under restricted access. When that material expires, the service should state which checks remain possible. I would test a restore with old records and exercise expiry across cached copies and generated exports, because those may carry the same information as the original.”

**Example:** A reviewer can read the basis for revision 9 and its recorded rule version after a source snapshot expires. Exact recalculation is available only while its versioned inputs and executable rules are retained.

**Deep dive / verification:** A digest can help check whether bytes supplied later match a previously recorded digest, assuming an appropriate hash and trustworthy stored reference. It cannot reconstruct the attachment or establish authorization. Test older rule versions, expiry during a restore, and derived records that contain raw fields. Keep internal and user-visible availability states explicit.

**Follow-ups:** Can you keep the explanation indefinitely? Treat it as data with its own purpose and retention. Review whether the text encodes details that should expire with the source.

---

**11. Count distinct evidence IDs in many fixed history ranges**

**Say aloud:** “For a fixed array and many known queries, I would answer them offline, meaning I can reorder the work and return answers in the original order. Sort the queries by their right endpoint and sweep the array from left to right. Keep one marker per ID at its latest position in the prefix seen so far. When an ID repeats, remove its old marker and add the new one. A Fenwick tree stores partial sums and supports a point update or prefix sum in logarithmic time. Once the sweep reaches a query's right endpoint, an ID occurs inside the range exactly when its latest marker lies inside that range. Two prefix sums give the count without rescanning the range.”

**Example:** For `[A,B,A,C]`, the zero-based inclusive range `[1,2]` contains two IDs. After position 2, the markers for A and B are at positions 2 and 1.

```text
# Zero-based, inclusive queries
i = 0
for (left, right, id) by right:
    while i <= right:
        key = evidence[i]
        if key in last:
            add(last[key] + 1, -1)
        add(i + 1, 1)
        last[key] = i
        i += 1
    before = sum(left)
    upToRight = sum(right + 1)
    answer[id] = upToRight - before
```

**Deep dive / verification:** The tree uses one-based indices. Validate nonempty query bounds and return an empty result for zero queries. For n events and q queries, sorting costs O(q log q) and tree work costs O((n+q) log n) for n ≥ 2, assuming expected constant-time map operations. Extra space is O(n+q). Compare with a set per range for repeated IDs, singletons, repeated right endpoints and reversed query order.

**Follow-ups:** What if edits arrive between queries? The fixed sweep loses its validity. Small workloads can rescan, while a larger changing workload needs an update-capable index or a different offline algorithm that models time.

---

**12. Find evidence checks that appear on every successful audit path**

**Say aloud:** “Assume the workflow is a directed acyclic graph, so arrows show allowed transitions and there are no cycles. I would order its vertices so every edge points forward. In that order, count the paths from the start to each check. In reverse order, count the paths from each check to the finish. Multiplying the two counts gives the number of successful paths through that check. Every prefix can pair with every suffix because a shared vertex outside the check would imply a cycle. A check is mandatory when that product equals the total and the total is positive. I would use exact integers because a modest graph can have exponentially many paths, and wrapped counts can make the equality misleading.”

**Example:** In `S→A→C→T` and `S→B→C→T`, there are two successful paths. Check C is mandatory. A and B each lie on one path. Exclude S and T when returning checks.

```text
# order is topological
prefix[S] = 1
for u in order:
    for v in edges[u]:
        prefix[v] += prefix[u]
suffix[T] = 1
for u in reverse(order):
    for v in edges[u]:
        suffix[u] += suffix[v]
total = prefix[T]
if total == 0: return NO_ROUTE
return internal u with
    prefix[u] * suffix[u] == total
```

**Deep dive / verification:** Counts start at zero except the seeds. There are O(V+E) graph and arithmetic operations, with extra bit cost for addition and multiplication of exact integers. State whether duplicate edges identify distinct paths or should be deduplicated. Compare with exhaustive small-graph path enumeration. Test an unreachable finish and a diamond chain with more than 64 bits of paths.

**Follow-ups:** What if cycles are allowed and you only need mandatory checks? An exact reachability test removes one candidate at a time and checks whether the finish remains reachable. For many candidates, investigate dominators, which describe vertices that every start-to-target path must pass through.

# Coverage and next set

Core Java stream semantics, concurrency lifecycle, JVM diagnostic retention, Spring configuration binding, Hibernate historical associations, PostgreSQL coverage, Kafka checkpoints, and reconciliation design, authorization and coding.

Next set builds on the expiry states here. It will cover deletion propagation across derived views and how to prevent a restore from republishing expired evidence.
