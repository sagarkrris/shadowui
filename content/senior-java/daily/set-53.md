**Set 53 · 9 December 2026 · S53-Q01–S53-Q12**

Assume Java 21, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, and the Kafka 4.0 Java client. The scenarios and figures are illustrative. A reopened decision may need a different correction for each audience that relied on the original.

**1. Why did merging two Java StringJoiners leave mixed separators in a correction summary?**

**Say aloud:** “A StringJoiner builds text from elements separated by a delimiter, with optional text around the whole result. Its merge operation adds the other joiner's inner text as one element. It drops the other joiner's prefix and suffix, but it keeps the separators already present inside that text. That is useful when a group is deliberately one item. For a flat correction summary, I would keep a list of the underlying audience labels until formatting and join that list once with the final delimiter. If I inherit only a rendered summary, I would recover the labels from the original data. Splitting on punctuation is ambiguous when a label itself can contain that punctuation. This choice keeps presentation rules out of the data used for dispatch.”

**Example:** A receiver containing `Ops` uses `" | "`. The donor renders `[East, West]`. Merging yields `Ops | East, West`. Joining the three labels with the receiver's delimiter yields `Ops | East | West`.

**Deep dive / verification:** Test an empty donor, a donor with one empty element, and a label containing a delimiter. An empty donor contributes nothing. A joiner with an added empty element counts as nonempty. Joining the original labels costs time proportional to the number of labels plus the output length. Keep a structured representation for machine consumers.

**Follow-ups:** When is a mixed separator intentional? When group membership is part of the display, a group may be rendered as one item inside an outer list. Give the two levels visibly different semantics.

**Primary reference:** [Java 21 StringJoiner.merge](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/StringJoiner.html#merge(java.util.StringJoiner)).

---

**2. Two threads need to upgrade a read lock before issuing a local correction. What happens when conversion fails?**

**Say aloud:** “A read lock allows several readers, while a write lock grants exclusive access. With StampedLock, tryConvertToWriteLock can atomically upgrade a valid read lock when no other reader prevents it. A zero return means conversion failed and I still hold my read lock. I would keep the old stamp until I know the outcome. On failure, I release the read lock, acquire the write lock, and check the correction condition again. Another thread could have updated the state during that gap. On success, I keep the new write stamp and release that stamp once. For a path that usually writes, I would take a write lock immediately. That simplifies the lifecycle and avoids the conversion and retry path.”

**Example:** Both threads read `issuedRevision = 7` and want to install revision 8. If both must release their read locks, the second writer rechecks under the write lock and sees that revision 8 already exists.

**Deep dive / verification:** Hold two read stamps to force a zero result and assert that each original stamp can still be released. Exercise the sole-reader success path and coordinate a state change in the release/reacquire gap. Avoid blocking for a write lock while retaining your read lock. This protects local in-memory state. Cross-process issuance needs a durable concurrency contract.

**Follow-ups:** Can the winner call a helper that reacquires the same lock? Avoid that. StampedLock is non-reentrant, so the helper should assume the lock is already held or run after release.

**Primary reference:** [Java 21 StampedLock conversion](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/StampedLock.html#tryConvertToWriteLock(long)).

---

**3. How would you turn on temporary GC diagnostics for one running correction worker?**

**Say aloud:** “HotSpot unified logging lets me select JVM events by tag, choose a detail level, and direct them to an output. I would verify the specific worker process and inspect its current settings with jcmd. For a live latency incident, I would enable a narrow garbage-collection selection on a dedicated rotating file, record when it starts, and correlate it with queue and request measurements for the same worker. At the end I would turn off that output while preserving the worker's other logs. Runtime logging starts collecting from the configuration change onward, so it cannot reconstruct the earlier incident. If pauses fail to line up with the slowdown, I would investigate queue pressure or downstream waits before attributing the incident to garbage collection.”

**Example:** After checking `jcmd PID help VM.log`, inspect with `jcmd PID VM.log list`. The temporary output can select `gc*=debug` with `filecount=3,filesize=10M`. Use a known writable location and verify selection, rotation, and reversion on the same JDK build.

**Deep dive / verification:** Compare a representative worker with logging enabled and disabled. Detail can consume CPU and I/O even when rotation limits the retained files. Check effective process identity and attachment permissions. The global `disable` option clears logging configuration, so leave it alone when removing a single output.

**Follow-ups:** Could you enable these diagnostics before a restart-driven incident? Yes. Use startup `-Xlog` settings to capture events from the new process's startup.

**Primary references:** [JDK 21 jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html) and [JDK 21 unified logging](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html#enable-logging-with-the-jvm-unified-logging-framework).

---

**4. Why did Spring Boot stop auto-configuring a correction sender after a second transport bean appeared?**

**Say aloud:** “Spring Boot auto-configuration supplies beans when their conditions match. A bean is an object managed by the Spring container. ConditionalOnSingleCandidate asks whether there is a single qualifying choice of a type among the bean definitions processed so far. A second eligible transport can make the choice ambiguous. A single primary candidate can resolve that ambiguity, but I would use that only if the transport really is the application-wide default. For two audiences with different transport contracts, I would wire them explicitly and make the routing policy choose between the named transports. Then I would inspect the condition report and test the configuration with zero, one, and two candidates. I would also verify ordering if another auto-configuration creates the transport beans.”

**Example:** One `CorrectionTransport` bean enables the optional sender. Adding a second ordinary candidate with no primary disables that auto-configured sender. Explicit audience routing should use named or qualified dependencies.

**Deep dive / verification:** Use a Spring Boot context test with the transport-producing auto-configuration processed before the sender condition. Assert bean presence and the actual routed destination. A blanket primary designation can quietly change other injections. If delivery is required, test startup failure when the expected audience has no configured path.

**Follow-ups:** Would ConditionalOnBean solve this? It checks for presence. With two transports, a subsequent unqualified injection can still be ambiguous.

**Primary reference:** [Spring Boot 3.5 ConditionalOnSingleCandidate](https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/autoconfigure/condition/ConditionalOnSingleCandidate.html).

---

**5. A Hibernate receipt object shows the new timestamp in memory, but a fresh transaction sees the original. Why?**

**Say aloud:** “Hibernate's Immutable annotation can mark an entity as read-only for ordinary state synchronization. Dirty checking is the process of detecting changes to managed objects and turning them into database updates. Hibernate skips that work for an immutable entity. Java can still run a setter, so inspecting the same object can give a misleading impression that the receipt changed. I would give the receipt an API that reflects its intended immutability and insert a new receipt when there is new evidence. The new row should identify the relevant delivery attempt and its audience. I would verify the original and new rows from a fresh transaction. If several writers share the database, I would enforce any required append-only rule there too.”

**Example:** Changing a managed `@Immutable` receipt timestamp from 10:00 to 11:00 leaves that row unchanged. Inserting a separate attempt receipt records the 11:00 observation while keeping both pieces of evidence available.

**Deep dive / verification:** Compare emitted SQL and reload through a fresh persistence context after commit. Hibernate can save snapshot allocations on the immutable entity. Its mapping does not supply database-wide protection from other write paths. Keep any mutable delivery status in a separate model with explicit update rules.

**Follow-ups:** Does annotating a collection have the same runtime behavior? No. Hibernate documents an exception when a mapped immutable collection is modified, while ordinary in-memory changes to an immutable entity are ignored during state synchronization.

**Primary reference:** [Hibernate ORM 6.6 Immutable](https://docs.hibernate.org/orm/6.6/javadocs/org/hibernate/annotations/Immutable.html).

---

**6. A dashboard shows two NULL audience rows. How do you tell an unclassified delivery from a grand total?**

**Say aloud:** “A grouping set tells SQL which columns define one level of aggregation. I can request one count per audience and a grand total in the same query. PostgreSQL puts null in the audience column of the total because that column is absent from the grand-total grouping set. A real unclassified audience can also be null. I would return GROUPING(audience) as a separate field so the client can distinguish the two rows before it assigns display labels. I would also define the input grain, meaning what one row represents. If the goal is to count deliveries, joining a delivery to several attempt rows before grouping can inflate both the audience counts and the total.”

**Example:** For two classified deliveries and one NULL audience, the unclassified row is `(NULL, 0, 1)` and the total is `(NULL, 1, 3)`.

```sql
-- Contextual PostgreSQL query
SELECT audience,
       GROUPING(audience),
       count(*)
FROM scoped_deliveries
GROUP BY GROUPING SETS
    ((audience), ());
```

**Deep dive / verification:** Test real NULLs, empty input, and duplicate attempt rows. Here `scoped_deliveries` represents one row per delivery for one tenant and revision. The empty grouping set still supplies a total row for empty input, where count is zero. Inspect the query plan for memory and scan cost with realistic cardinalities.

**Follow-ups:** Can you use COALESCE to label NULL as “unclassified”? Apply GROUPING first. COALESCE by itself labels the total as unclassified too.

**Primary references:** [PostgreSQL 17 grouping sets](https://www.postgresql.org/docs/17/queries-table-expressions.html#QUERIES-GROUPING-SETS) and [grouping operations](https://www.postgresql.org/docs/17/functions-aggregate.html).

---

**7. A Kafka producer interceptor throws while adding a required correction header. Can the record still be sent?**

**Say aloud:** “A producer interceptor is a Kafka client hook that can inspect or transform a record before serialization and partition selection. An exception in onSend is logged, and Kafka can continue with the record from the last successful interceptor or with the caller's original record. I would therefore construct and validate the required correction identity before calling send. I would put tenant scope and correction identity in the application's versioned contract and have the consumer reject missing required fields through a defined handling path. An interceptor is a reasonable place for optional telemetry. I would test failures with the interceptor installed and read the actual records back. A successful producer result cannot tell me that the required header made it into the record.”

**Example:** An interceptor intended to attach `correction-id` throws. A producer send can still succeed. The first-line validator should reject the incomplete record before submission, even when interceptors are disabled.

**Deep dive / verification:** Exercise a thrown interceptor, multiple interceptors, telemetry without its destination, and a producer success followed by a downstream contract rejection. Treat downstream schema conformance and application of the correction as separate evidence. Avoid rewriting routing keys in optional middleware since it can change partition selection when no partition is specified.

**Follow-ups:** Can an acknowledgment interceptor replace application handling of send results? Use the send result or callback for producer outcomes. Interceptor failures do not propagate to the application. Consumer application of the correction requires separate evidence.

**Primary reference:** [Kafka 4.0 ProducerInterceptor](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/producer/ProducerInterceptor.html).

---

**8. An old eligibility decision reaches a downstream workflow during impact discovery. How do you find every affected action?**

**Say aloud:** “I would define affected work as actions executed using the withdrawn decision, including actions that were already queued when we reopened it. I would make each downstream system record the decision revision in the same local transaction as its action when possible. On reopening, I would establish a cutover at the action boundary so new work uses the replacement revision or waits. Then I would reconcile each downstream action log through a checkpoint that covers any old-revision work still permitted to finish. A one-time query at reopen can miss an in-flight action. I would keep audience-specific correction tasks for the resulting actions and make any destination that cannot account for its work explicitly unresolved. That gives operations a finite, explainable closure condition.”

**Example:** Billing has already applied a fee. Fulfillment has a pending release. Trace both to revision 7, cancel the pending release if it has not acted, and plan a separate billing adjustment if policy requires one.

**Deep dive / verification:** Exercise a worker completing during discovery, a replay of old queued work, and a destination whose receipt feed lags its action commit. A checkpoint is a reported position through which actions are accounted for. It is useful only with a defined cutover and reliable logging. Human actions and external effects may require separate evidence.

**Follow-ups:** What if one legacy destination cannot enforce the cutover? Pause or isolate its outstanding path where possible and reconcile its authoritative records. Escalate any uncovered time range explicitly.

---

**9. How do you keep an audience-specific correction from revealing the original restricted explanation?**

**Say aloud:** “I would treat the correction as a new disclosure decision. The recipient may be entitled to the updated outcome without being cleared to see the original reasoning or internal notes. I would build each audience's payload from an explicit allowlist of fields and authorize access using trusted tenant and audience membership. A reference to the old decision should be scoped so the service can resolve the history internally, while opening the original still enforces its own policy. I would also apply the audience contract to templates, attachments, and retry payloads. The test I care about is the complete serialized message. I would verify that a reason added to the internal record never appears in the partner version just because someone adds a new field.”

**Example:** A partner receives a case reference, a corrected eligibility outcome, and an effective time. An internal reviewer also gets the review rationale. Generate both from explicit payload types.

**Deep dive / verification:** Test mixed tenant/audience inputs, withdrawn membership, a new sensitive field, and access via the old-decision reference. Treat free text and attachment metadata as part of the disclosure boundary. If publication and entitlement changes can race, define which system owns the final authorization decision and how it handles uncertain entitlement.

**Follow-ups:** Is checking the audience in the request body enough? The body expresses intent. Match it against the authenticated caller's authorized audience and the tenant-scoped record.

**Primary reference:** [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

---

**10. Two hundred sampled reads show the corrected decision. What does that establish about propagation?**

**Say aloud:** “I would first ask how the reads were sampled and which user paths they covered. If they are independent draws from a stable target distribution, with a consistent way to detect a stale read, zero stale reads in two hundred trials gives a one-sided ninety-five percent upper bound of about one point five percent on the stale-read rate. I get that by finding the rate at which the chance of seeing zero failures would be five percent. I would use that result as a statistical check, then separately verify mandatory audiences and known copies. Repeatedly querying one warmed cache gives much weaker evidence about other audiences. If closure requires every mandatory destination to apply the revision, I would require evidence from each destination.”

**Example:** At a 1% stale rate, the chance of seeing zero stale reads in 200 independent trials is about 13.4%. Zero failures therefore do not establish a rate below 1% at 95% confidence under this model.

**Deep dive / verification:** Solve `(1 - p)^n = 0.05` for `p`. The result for `n = 200` is about 1.49%. Group checks by tenant or serving path where pooled sampling masks a small audience. Probe the canonical trace, cached reads, and any exported copies that are in scope. A finite inventory can be reconciled exhaustively instead.

**Follow-ups:** How many independent clean reads make the same upper bound less than 1%? At least 299. Choose the sampling plan and threshold before collecting the evidence.

**Primary reference:** [NIST binomial proportion intervals](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm).

---

**11. Find every time span when exactly one of two audiences was serving a stale decision**

**Say aloud:** “I would treat each delivery window as a half-open interval. It includes its start and excludes its end, so touching endpoints do not create time overlap. For each audience, I would record a plus one at each start and a minus one at each end. I would sort those events and apply all changes at a timestamp together. The two active counts then describe the span up to the next timestamp. I would emit that span when exactly one count is positive, joining neighboring output spans because the question asks only whether one audience was stale. Counts handle overlapping windows within the same audience. Sorting costs O(n log n) time for n input intervals, and the event list takes O(n) space.”

**Example:** A has `[1,4)` and `[2,5)`. B has `[3,6)`. The result is `[1,3)` and `[5,6)`. If you need to report which audience was stale, retain its label and merge only adjacent spans with the same label.

```text
# Sum each audience's deltas
# at each time before scanning.
a = b = 0
for each consecutive pair t, u:
    a += deltaA[t]
    b += deltaB[t]
    if (a > 0) != (b > 0):
        append or merge [t, u)
```

**Deep dive / verification:** Reject reversed intervals and ignore empty ones, or allow their equal-time events to cancel. Use an ordered timestamp comparison without subtraction. Test touching endpoints, overlapping windows from the same audience, duplicate intervals, switches at the same instant, and no intervals. Compare against direct coverage counts on small integer timelines.

**Follow-ups:** Why not flip an audience's boolean at each endpoint? Overlapping windows from the same audience would flip true coverage off prematurely. The count tracks how many are still active.

---

**12. Find the fewest insertions and deletions to turn an old checklist into its corrected version**

**Say aloud:** “A subsequence keeps items in their original order while allowing gaps. With only single-item insertions and deletions, the items we keep must form a common subsequence of both checklists. I would find the length of the longest such subsequence with dynamic programming, which solves the problem for increasing pairs of prefixes. If the last items match, I can keep that pair and add one to the optimum for both shorter prefixes. Otherwise, I take the better result from dropping one tail or the other. If the list lengths are m and n and the best shared length is L, the minimum edits are m plus n minus twice L. I would retain the table if the caller also needs the edit script.”

**Example:** From `[review, hold, review]` to `[review, publish, review]`, retain the two review occurrences, delete hold, and insert publish. The minimum is two edits. Matching compares item codes, which may repeat.

```text
# dp starts with zeroes.
for i = 1 through m:
    for j = 1 through n:
        x = old[i - 1]
        y = corrected[j - 1]
        if x equals y:
            keep = dp[i-1][j-1]
            dp[i][j] = 1 + keep
        else:
            up = dp[i-1][j]
            left = dp[i][j-1]
            best = max(up, left)
            dp[i][j] = best
return m + n - 2 * dp[m][n]
```

**Deep dive / verification:** The table takes `O(mn)` time and space. Rolling rows reduce score-only space to `O(min(m,n))`. Backtrack the full table for an edit script, break ties consistently, and replay the script against the old list. Check empty and equal inputs, repeated codes, and reversed lists. Bound resource usage before accepting long lists.

**Follow-ups:** What changes if replacement has unit cost? Add a transition that replaces a mismatched pair. One replacement can cost less than the delete-plus-insert implied by the current model.

# Coverage and next set

**Coverage:** Java text construction, lock conversion, live JVM diagnostics, Spring Boot bean selection, Hibernate immutable state, PostgreSQL grouping, Kafka producer hooks, downstream impact discovery, audience authorization, sampling, interval sweeps, and sequence dynamic programming.

**Next set:** Use the corrected decision history to design long-term self-service reconciliation and decide which original evidence must stay available.
