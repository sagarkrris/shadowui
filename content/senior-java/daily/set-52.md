**Set 52 · 8 December 2026 · S52-Q01–S52-Q12**

Use Java 21, Spring Boot 3.5, Jakarta Persistence 3.1 with Hibernate ORM 6.6, PostgreSQL 17, and Kafka Streams 4.0 for the version-specific answers. The repair scenarios and figures are illustrative. Explain the contract aloud before reading the verification notes.

**1. Constructing an EnumMap from an empty repair result throws. Why does the populated case work?**

**Say aloud:** “An enum defines a fixed set of named values, and EnumMap is specialized for keys from one enum type. The constructor taking a general Map must work out which enum type it should use. With entries it can learn the type from a key, and another EnumMap already carries that information even when empty. An empty plain map supplies neither. I would create the destination using the explicit enum class, then copy the entries. That handles an empty repair just as deliberately as a populated one and gives iteration in declaration order. I would still define what an omitted status means. If absence means unassessed, I would preserve it instead of seeding every status with zero and making an unassessed result look measured.”

**Example:** Contextual Java uses `new EnumMap<EvidenceStatus, Integer>(EvidenceStatus.class)` and then `putAll(counts)`. An empty `Map.of()` contributes no entries and the type is already known.

**Deep dive / verification:** Test empty generic maps, empty EnumMaps, and input whose insertion order differs from enum declaration order. EnumMap uses an array internally and basic operations take constant time in the JDK implementation. Access needs coordination for concurrent mutation. Keep stable persisted codes independent of the enum's ordinal.

**Follow-ups:** Can a value be null? Yes. A get returning null also occurs for a missing key, so use containsKey if that distinction is part of the contract.

**Primary reference:** [Java 21 EnumMap](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/EnumMap.html).

---

**2. One verifier times out at a CyclicBarrier. Why do healthy peers fail too?**

**Say aloud:** “A barrier is a meeting point where a fixed set of threads wait for everyone to arrive. A cyclic barrier can be reused after a successful round. If a waiter times out before arrival completes, Java breaks that round and releases the other waiters with a broken-barrier error. This keeps healthy workers from treating a partial set of evidence as complete. I would have a coordinator abort the whole attempt, discard its partial results for closure, and wait for the old workers to stop before starting a fresh attempt. I would give the new attempt its own barrier and attempt ID. Resetting a shared barrier while old workers can still arrive risks mixing participants from different attempts.”

**Example:** A barrier expects three verifiers. The first waits with a deadline, the second waits without one, and the third never arrives. The first receives `TimeoutException` and the second receives `BrokenBarrierException`.

**Deep dive / verification:** Use a harness deadline, coordinate two waiters with the third deliberately absent, and assert that neither proceeds into the next phase. Test a successful round afterward using the new attempt. A barrier can strand callers if a worker never arrives and no waiter or supervisor has a deadline. Blocking a pool with fewer worker slots than barrier parties can prevent the remaining participants from ever running.

**Follow-ups:** Can a barrier action fail the group? Yes. The last arriving thread runs the action before releasing the others. An exception from the action breaks the barrier, so keep that action small.

**Primary reference:** [Java 21 CyclicBarrier](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CyclicBarrier.html).

---

**3. Two repair plugins share a Java class name. How can they cache independent inspection plans?**

**Say aloud:** “A defining class loader is the JVM component that defines a class from its bytes. Two independently defined classes can have the same binary name and still be distinct types. If I cache inspection plans by name, I risk sending one plugin a plan containing methods from the other plugin. For a plan derived solely from a runtime class, I would use ClassValue keyed by its actual Class object. It computes lazily and installs one associated value atomically, although multiple threads may run the computation on the first miss. I would make the computation safe to repeat and keep external registration out of it. If the plan also depends on an evidence policy revision, I would scope the association to that immutable policy or include the revision in the design.”

**Example:** Two independently defining plugin loaders each load `com.example.Evidence`. One class has a string accessor and the other an integer accessor. A name map collides. Each Class gets its own plan.

**Deep dive / verification:** Load two test classes of the same name through isolated loaders and invoke each plan against its own instance. Race cold reads and assert that all callers receive the installed plan, without requiring exactly one computation. Avoid retaining plugin classes in other long-lived registries. Removing a ClassValue association allows recomputation and supplies no cleanup callback for the old plan.

**Follow-ups:** Why avoid a plan based on the first instance? The association is class-wide. Instance-dependent choices would make the first successful calculation silently govern other instances.

**Primary references:** [Java 21 ClassValue](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassValue.html) and [Java 21 JVM Specification §5.3](https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html#jvms-5.3).

---

**4. Spring Boot starts with a repair expiry policy even though a mounted policy directory is absent. How would you make that behavior explicit?**

**Say aloud:** “Spring Boot can read a configuration tree, where file names become property keys and file contents become their values. The optional prefix on a config import allows startup when that location is missing. That can be useful in local development. For production I would make a mandatory mount a required import, and separately validate the bound policy fields. A directory can exist with a missing file, or a value could be supplied by a higher-priority source. I would make the effective configuration visible through a safe policy revision and startup diagnostics. If unrelated service functions must stay available, I would define an explicit closure-disabled state for unavailable policy and refuse closure in that state. That degraded mode would be a deliberate operational choice with an alert.”

**Example:** A production import uses `configtree:/etc/repair-policy/`. Files named `repair.policy.revision` and `repair.policy.max-age` bind to a validated properties object. The development profile can use an optional import and an explicitly supplied local policy.

**Deep dive / verification:** Test startup with an absent mount, present-but-empty mount in an environment without fallback values, malformed duration, and a higher-priority override. Required import checks location availability, while binding and policy validation check effective values. Verify the production deployment's precedence rules. A mounted file changing does not by itself rebuild a standard Boot application context.

**Follow-ups:** How do you prove which policy governed a decision? Store the effective immutable policy revision with the decision and reject revision reuse for different policy contents.

**Primary reference:** [Spring Boot 3.5 external configuration and configuration trees](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html).

---

**5. Does a pessimistic JPA lock on a repair freeze all the evidence rows linked to it?**

**Say aloud:** “A pessimistic lock asks the database to protect selected state while the transaction is open. A lock on a repair entity normally applies to the rows holding that entity's own persistent state. It does not automatically lock evidence entities through a relationship. Jakarta Persistence defines an extended scope for certain collection and join-table rows, but even that scope is not a guarantee against new matching rows or changes to referenced entities. For a closure rule over the whole evidence set, I would require all writers, including ingestion, to acquire the same case lock before changing the decision inputs. I would take that lock before reading evidence at the chosen isolation level. Then I would test actual SQL and concurrent writes on the provider and database we deploy.”

**Example:** Lock repair 81 with `PESSIMISTIC_WRITE`. Link rows in a join table associate the repair with standalone observation entities. A transaction editing an observation's verdict can still succeed if it only touches the referenced observation row and does not participate in the case-lock protocol.

**Deep dive / verification:** Hibernate ORM 6.6 documents a limitation in its support for the standard lock scope property. Use the explicit case lock in this stack. Try changing a referenced entity and inserting another link while a closure transaction holds its lock. Repeat with all relevant writers following the case-lock rule. Lock the case before reading the evidence in a PostgreSQL READ COMMITTED transaction. Reusing an earlier snapshot can undermine that check at stronger isolation levels. Keep the transaction short and define a lock order for operations affecting multiple cases.

**Follow-ups:** Can an explicit lock on every existing observation solve the problem? It can protect those selected rows. A concurrent insert can still introduce a phantom, a new row matching the predicate. A common parent lock works when every relevant writer follows that protocol.

**Primary references:** [Jakarta Persistence 3.1 §3.4.3, pessimistic locking](https://jakarta.ee/specifications/persistence/3.1/jakarta-persistence-spec-3.1) and [Hibernate ORM 6.6 explicit locking](https://docs.hibernate.org/orm/6.6/userguide/html_single/#locking-jpa-query-hints).

---

**6. A PostgreSQL closure transaction starts before expiry but reaches its decision afterward. Which clock belongs in the check?**

**Say aloud:** “An expiry policy needs to name the instant when validity is judged. PostgreSQL current timestamp is fixed at transaction start, which is useful for consistent accounting across statements. A long repair can therefore read a time that predates expiry even after the expiry deadline has passed. If the policy judges validity after the closure transaction acquires its row lock, I would acquire that lock, capture clock timestamp once, and compare every relevant expiry with that captured value. I would store the same value on the decision and use a strict comparison so evidence expires at the boundary. I would also keep the transaction short. This establishes validity at the recorded decision check. A requirement about when another service receives the decision would need a separate deadline and check.”

**Example:** A transaction begins at 09:59:50 UTC and acquires its decision lock at 10:00:05. Evidence expires at 10:00:00. Transaction time still reads 09:59:50. A fresh clock sample after acquiring the lock rejects the evidence.

**Deep dive / verification:** Force lock contention in two sessions and test equality, expired evidence and fresh evidence. Statement timestamp is fixed at statement start and may also predate the end of a lock wait inside that statement. A wall clock can move with system clock adjustments. Use the authoritative service clock for this policy and monitor clock health. Writes that change decision inputs must participate in the locking or revision protocol.

**Follow-ups:** Can the deadline pass before COMMIT? Yes. The recorded observation time is the guarantee here. A separate execution or publication deadline needs checking at that boundary.

**Primary reference:** [PostgreSQL 17 current date and time functions](https://www.postgresql.org/docs/17/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT).

---

**7. A Kafka Streams state store cannot answer what policy applied to old evidence. When is a versioned store sufficient?**

**Say aloud:** “A versioned key-value store keeps several timestamped values for the same key. You can ask for the latest policy version at or before the evidence time, assuming the timestamps represent the policy's effective time. That is useful if your supported replay window fits inside the history retention of the store. A Kafka Streams versioned store also rejects writes sufficiently far behind observed stream time, so arrival delay matters as well as query age. I would observe rejected writes and route unsupported historical queries to an authoritative policy archive. I would also make the policy for equal key and timestamp explicit, because a second put at that timestamp replaces the first. Falling back to the current policy would change the meaning of the historical decision.”

**Example:** Store policy A at minute 10 and B at minute 30. An as-of lookup at minute 20 returns A while history is available. If the store's observed stream time later reaches minute 100 with 40 minutes of retention, minute 20 is outside the guaranteed lookup window.

**Deep dive / verification:** Test out-of-order writes, equal timestamps, deletions and lookups after another key advances observed stream time on the same partition. Outside the window the latest record may still be returned when the query is newer than that latest record, so a non-null value alone does not certify historical coverage. Size retention for the supported replay horizon and account for extra storage.

**Follow-ups:** Can this represent both effective time and when the system first learned about a policy? One timestamp axis cannot answer both questions. Preserve those axes separately when audits require them.

**Primary reference:** [Kafka Streams 4.0 VersionedKeyValueStore](https://kafka.apache.org/40/javadoc/org/apache/kafka/streams/state/VersionedKeyValueStore.html).

---

**8. Two required services disagree about the same repaired customer record. How should the closure workflow decide?**

**Say aloud:** “I would first define what counts as evidence for this decision. Each observation needs the tenant, record, repair revision, source and observation time. I would classify an absent observation as missing, an old one as expired, and two comparable observations with different outcomes as a conflict. If both services are required, I would close only when both still support the same closure revision at the authoritative check. I would model a conflict as a durable state with an owner and a deadline for escalation. The escalation should include the disputed facts and customer impact so someone can decide how to investigate. A later retry can supply fresh evidence, but a retry or a timeout should never silently turn a disagreement into success.”

**Example:** Both billing and customer display are required for case 81. Fresh observations for revision 6 report `corrected` and `still incorrect`. Persist the conflict and notify the owning team from the recorded transition. A later successful closure requires the current revision to satisfy the policy.

**Deep dive / verification:** Separate ingestion retries from closure. Test permutations of the same observations, actor retries, expiry during review, and an unrelated tenant with the same record number. Record which evidence revisions a closure attempt saw and protect that basis through commit with the same locking or revision protocol. This protects the evidence used for the decision. Independent source observations do not create a common live snapshot, so any later source changes need their own detection and reopen policy. Requiring all sources lowers availability when one source is down. A quorum may be appropriate for equivalent replicas under an explicit quorum protocol, which is a different requirement from two distinct serving functions.

**Follow-ups:** What if the investigation SLA expires? Keep closure blocked unless a separately authorized override policy applies. Escalate with the reason and retain the prior evidence for review.

---

**9. One engineer belongs to both repair roles. How would you enforce independent approval of an override?**

**Say aloud:** “Separation of duties means splitting sensitive actions so one person cannot complete the whole workflow alone. Role checks tell me who may propose or approve. I would also enforce that the authenticated approver and proposer are different people for the same override. The approval should identify the tenant, repair, proposal revision, scope and expiry, so a later edit requires new approval. The execution boundary should verify those facts and consume the authorization as part of the durable decision. I would preserve who acted and which proposal they approved. This makes emergency closure slower, so I would give the team an explicit escalation route and on-call coverage. A shared account would undermine the control because the system could no longer establish independent actors.”

**Example:** Rina proposes approval for case 81, revision 6. Rina holds both roles and is denied as approver. Omar can approve that revision. A later change to revision 7 requires a new approval.

**Deep dive / verification:** Identify actors consistently across aliases and delegated sessions. Test two requests consuming the same approval, role changes before execution, expired approvals, and cross-tenant or revision mismatches. If commit triggers a remote action, persist intent and reuse the durable decision ID on retry. Define separately whether role revocation invalidates an outstanding approval.

**Follow-ups:** Does this prove the two people independently evaluated the evidence? It establishes distinct authenticated actors under the chosen identity model. Review quality needs its own process and audit.

**Primary reference:** [NIST SP 800-53 Rev. 5, control AC-5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final).

---

**10. New evidence invalidates a closure that customers can already reference. How do you reopen the case without losing its history?**

**Say aloud:** “I would store each decision as an immutable record with the case identity, observed evidence, policy revision and decision time. If later evidence justifies reopening, I would append a decision that points to the closure it supersedes. The current case state can be a pointer to the latest decision. I would update that pointer only if it still names the expected predecessor, in the same transaction as the append. If the pointer update affects zero rows, I would roll back the append, reload the new history, and check whether the reason still applies. The customer-facing view can show the case is reopened while the original decision remains addressable under the caller's access controls. I would link outbound messages to the new decision ID so retries can be reconciled.”

**Example:** Closure D31 was based on evidence E12. New evidence E19 contradicts it. Reopen D32 references D31 and E19. A request for D31 still sees the original recorded basis while the case now resolves to D32.

**Deep dive / verification:** Race two appends from D31, interrupt between append and pointer update, and retry the successful request. Verify a single committed successor and stable decision links. A per-case revision orders decisions consistently without comparing clocks across services. Retain only authorized, necessary evidence, and design retention for raw payloads separately from the minimal audit record.

**Follow-ups:** Can this history live only in application logs? Logs can help diagnose failures. An authoritative history also needs durable, transactionally consistent writes and access-controlled lookup by decision ID.

---

**11. Find the shortest distinguishing prefix for each fixed-width evidence identifier.**

**Say aloud:** “A distinguishing prefix is the shortest leading string that only one identifier starts with. I would first sort the identifiers lexicographically, which places all strings with the same prefix in one contiguous block. For each identifier, I only need the longest common prefix with its previous and next neighbors. If any identifier farther away shares a prefix, the neighbor between them shares it too. The answer is one character beyond the larger common prefix, with at least one character for a singleton. If that would exceed the identifier width, the value has a duplicate and cannot be distinguished by any prefix. I would return the results in original input order and keep the full identifier as the durable reference.”

**Example:** With `a10, a12, b40, b40`, the first two need all three characters. Both copies of `b40` have no unique prefix. A single `a10` receives `a`.

**Contextual pseudocode:**

```text
rows = (identifier, index) pairs
sort rows by identifier
for each sorted row i:
    L = prefixLength(i, i - 1)
    R = prefixLength(i, i + 1)
    length = 1 + max(L, R)
    if length > width:
        save NONE at row.index
    else:
        save length at row.index
```

**Deep dive / verification:** Input is nonempty-width canonical ASCII with equal widths, with an empty collection allowed. In the pseudocode, prefixLength counts equal leading characters and returns zero when the neighbor is absent. Save each result at the row’s original index. Comparison sorting is O(n log n × width) in the worst case and the neighbor scans add O(n × width). Auxiliary storage is O(n), counting rows and results, excluding input strings. Compare against a brute-force startsWith count on small inputs including duplicates, empty collections and singletons. Prefixes are display conveniences because a growing catalog may require longer prefixes.

**Follow-ups:** How would you support incremental inserts? A trie, a tree indexed by successive characters, can store counts per prefix. Updating counts and finding the first count of one take O(width), at the cost of additional prefix storage.

---

**12. Find an evidence route that uses the fewest manual handoffs when automated handoffs are free.**

**Say aloud:** “I would model services as vertices in a directed graph. Each allowed handoff is an edge with cost zero for automated or one for manual. With just these two weights I can use zero-one breadth-first search. It keeps candidates in a deque, a queue that admits work at either end. When a candidate path improves the manual count for a destination, a zero-cost edge goes to the front and a one-cost edge goes to the back. This processes the current cost before the next one. I would record the incoming edge only on a strict improvement so ties and free cycles do not rewrite the route. The result is the minimum manual count and an actual path, or an explicit unreachable result.”

**Example:** `A → B → D` has two manual handoffs. `A → C → E → D` costs zero, zero, then one. Choose the latter even though it visits more services.

**Contextual pseudocode:**

```text
dist[*] = infinity
dist[start] = 0
pushFront(start, 0)
while deque is not empty:
    (u, cost) = popFront()
    if cost != dist[u]:
        continue
    for each edge e from u:
        (v, w) = e.target, e.cost
        d = cost + w
        if d >= dist[v]:
            continue
        dist[v] = d
        parentEdge[v] = e
        if w == 0: pushFront(v, d)
        else: pushBack(v, d)
```

**Deep dive / verification:** Adjacency lists give O(V + E) time. A current-distance pop settles its vertex because the deque is ordered by distance. Old entries are skipped. The deque with saved distances has O(V + E) auxiliary storage as a conservative bound. Validate endpoints and weights, then compare with a heap-based shortest path reference on small graphs including free cycles, unreachable targets, parallel edges and start equal to target. Check the returned path's edge costs as well as the optimum.

**Follow-ups:** What if among equal manual counts you also want the shortest route? Use lexicographic Dijkstra with pairs (manual count, hops), adding (edge cost, 1) per edge. This changes the objective and can require a heap.

**Reference:** [0–1 BFS deque invariant](https://cp-algorithms.com/graph/01_bfs.html).

---

# Coverage and next session

This set covers enum-key collections, barrier failure recovery, class-loader identity, Spring Boot configuration, JPA lock scope, database clock semantics, Kafka historical lookup, conflict escalation, independent approval, immutable decisions, and two coding exercises. Set 53 will build on reopening a decision when a downstream audience has already acted on it, including audience-specific correction and proof of propagation.
