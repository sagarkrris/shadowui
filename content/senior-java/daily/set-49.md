# Set 49 — Bounded brownouts and safe restoration

7 December 2026 · S49-Q01–S49-Q12

Assume Java 21 without preview features, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, and Apache Kafka 4.0 where named. A brownout here is a deliberate, time-limited interruption of an old feature that reveals remaining dependencies before permanent removal. The service examples are illustrative. The coding exercises use pseudocode.

**1. A malformed Java rollout setting silently disables the legacy path. How would you design the configuration contract?**

**Say aloud:** “I would distinguish missing configuration, an explicit setting, and an invalid update. Java's Boolean.parseBoolean returns false for a typo as well as for false, so it collapses cases that an operator needs to distinguish. For a brownout I would model the named modes directly, validate the payload and publish the mode, cohort and expiry together only after validation. On startup I would choose an explicit safe default for this experiment or reject startup if no safe operating mode is defined. During live updates an invalid payload leaves the previous validated policy in effect until its original expiry, and raises an alert. I would expose the effective revision and reason so an operator can see when the desired update failed to apply.”

**Example:** Revision 18 says `observe`. Revision 19 says `enfroce` for region A. The update is rejected, and the active revision remains 18. No expiry is extended by the rejected update.

**Deep dive / verification:** Validate once per update, then read one immutable snapshot for a request's routing decision. Exercise a missing value, an unknown token, valid rollback, expired policy and out-of-order delivery. Couple the revision check with publication so two racing updates cannot apply in reverse order.

**Follow-ups:** Why include the revision in telemetry? It lets operators distinguish a rejected update from a valid revision that has yet to reach every replica.

**Primary reference:** [Java 21 Boolean.parseBoolean](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Boolean.html#parseBoolean(java.lang.String)).

---

**2. Recovery probes wait behind fresh Java requests despite a fair semaphore. How can that happen?**

**Say aloud:** “A semaphore limits concurrent work by handing out permits. The Java API allows the immediate tryAcquire method to take an available permit even when other threads are already queued on a fair semaphore. If foreground requests call that method while probes use a blocking acquisition, new arrivals can repeatedly get ahead of a waiting probe. I would first choose the priority policy we actually want. If both classes share a queue, I would use the timed overload with the remaining wait budget, since it respects fairness for a fair semaphore. If probes must get capacity even under foreground pressure, I would explicitly reserve a small share of the existing downstream budget for them. I would measure waiting and rejection by request class.”

**Example:** A probe waits for the tenth permit. After one request releases a permit, a fresh untimed caller can take it before the probe acquires it. Reserving one of the ten permits for probes keeps total concurrency at ten.

**Deep dive / verification:** Fairness orders acquisition at internal ordering points, which differ from external arrival timestamps. A reservation can leave capacity idle. Test acquisition failures, interrupts and successful completions, release only after successful acquisition, and measure actual downstream concurrency across replicas.

**Follow-ups:** Does a zero-second timed acquisition queue indefinitely? It returns immediately if the permit cannot be acquired under the fairness policy and can also throw on interruption.

**Primary reference:** [Java 21 Semaphore fairness and acquisition methods](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/Semaphore.html).

---

**3. An endpoint name was restored in DNS, but existing JVMs still cannot connect. Where would you look?**

**Say aloud:** “I would separate name resolution from establishing a connection. DNS maps a name to addresses, and a resolver can cache a failed answer for a period called its time to live. Java's InetAddress can also cache unsuccessful lookups, independently of an upstream DNS resolver. A successful lookup from a fresh process shows that one lookup path works. A process that saw the earlier failure can still return its cached result. I would compare an affected process, a fresh replica and the actual resolver, then distinguish UnknownHostException from a TCP connection or TLS failure. Before a brownout I would exercise restoration with an already-running client. Keeping the hostname resolvable and switching traffic behind it can avoid making DNS recovery part of the rollback.”

**Example:** A process caches failure at second 5 with a configured ten-second negative lifetime. DNS comes back at second 6. That process can still fail around second 12 while a fresh process with a working upstream lookup succeeds.

**Deep dive / verification:** Check the effective Java security property `networkaddress.cache.negative.ttl` and the client's actual resolver. Lower lifetimes can increase load on the resolver. Tests should include upstream negative caching and a second run in a long-lived caller. Once resolution succeeds, separately check address selection, connection reuse and TLS.

**Follow-ups:** Would a faster DNS lookup fix a connection still bound to an old address? The client's connection lifetime and replacement policy govern when it starts a new connection.

**Primary reference:** [Java 21 InetAddress caching](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/net/InetAddress.html), [RFC 2308 DNS negative caching](https://www.rfc-editor.org/rfc/rfc2308).

---

**4. An optional supplier API is down and every Spring Boot pod loses readiness. How would you contain the outage?**

**Say aloud:** “Liveness tells the platform whether the process should be restarted. Readiness tells the platform whether this replica should receive service traffic. If every replica includes the same optional supplier in readiness, a single supplier outage can remove every instance and take down features that never use that supplier. I would keep the shared optional check in a separate diagnostic health group and report the affected capability at the request boundary. For example, order history can remain available while new shipping quotes report temporary unavailability. A replica-specific prerequisite that breaks every useful request can still belong in readiness. I would exercise the failure through real ingress, including a mixed fleet, because one process returning an expected probe status only tests the local side of the routing decision.”

**Example:** All six replicas lose the optional quotes supplier. The quotes route responds with an explicit temporary failure while existing order reads remain routable. A replica with its own broken listener fails the serving-path probe.

**Deep dive / verification:** Spring Boot 3.5 readiness omits additional health indicators by default. Verify separate statuses, and use a probe on the application port when an independent management listener could report healthy during a serving-port failure. Keep per-capability synthetic checks so a green readiness result does not conceal the quote outage.

**Follow-ups:** What if the supplier really is required for every request? Compare endpoint removal with keeping the app routable to return a controlled failure, including how the ingress behaves when all endpoints disappear.

**Primary reference:** [Spring Boot 3.5 Actuator health groups and availability probes](https://docs.spring.io/spring-boot/3.5/reference/actuator/endpoints.html#actuator.endpoints.kubernetes-probes).

---

**5. A Hibernate restoration probe passes while the primary database still rejects reads. What did it exercise?**

**Say aloud:** “I would check where Hibernate obtained the entity. The persistence context holds managed objects for one session, and an enabled second-level cache can share cached entity data across sessions. Finding a known entity can therefore succeed without reaching the database. For a narrowly scoped storage probe I would open a fresh session and run a bounded, uncached check over the same datasource and database role as the real operation. If the path reads a specific table, I would make the check exercise the relevant permissions and data, because selecting a constant only shows that SQL can run. I would keep a functional probe as a separate check so a working database does not obscure a bad mapping or application query.”

**Example:** A lookup for reference row 42 passes from the entity cache. A fresh-session, noncached read of that row through the feature datasource fails with a table permission error. A constant query had succeeded using that role.

**Deep dive / verification:** In Hibernate ORM 6.6, `CacheMode.IGNORE` bypasses normal second-level cache reads and puts. It does not evict already-managed state. Ensure the probe does not route to a replica when it must establish primary health. Verify emitted SQL and test warm-cache behavior under injected permission and connection failures.

**Follow-ups:** Would evicting the entity cache before each probe work? It changes shared behavior and can send unrelated traffic to the database. Isolate the probe from cached state instead.

**Primary reference:** [Hibernate ORM 6.6 CacheMode](https://docs.hibernate.org/orm/6.6/javadocs/org/hibernate/CacheMode.html), [Hibernate ORM 6.6 caching](https://docs.hibernate.org/orm/6.6/userguide/html_single/#caching).

---

**6. Every SQL statement respects its timeout, yet a restored write path ties up PostgreSQL sessions. How do you bound it?**

**Say aloud:** “I would separate the time spent acquiring a database connection, waiting on a lock, running statements, and keeping the transaction open. A PostgreSQL statement timeout is a limit on an individual command. Several commands can each succeed within that limit while their transaction holds locks long enough to block other work. PostgreSQL 17 can also enforce a transaction timeout, which terminates the session if the transaction runs too long. I would choose that limit alongside the application deadline and shorter ordinary lock or statement limits, then confirm the pool discards a terminated connection. I would also leave time to respond to the caller and handle an uncertain commit result if the connection is lost at that boundary.”

**Example:** Three statements take 70 ms each and application work between them takes 40 ms. Each statement fits an 80 ms limit, while the transaction takes about 250 ms. A 200 ms transaction limit would terminate that session.

**Deep dive / verification:** `lock_timeout` applies per lock acquisition attempt. A transaction timeout at or below a statement timeout makes the longer or equal statement limit ineffective under PostgreSQL's documented rules. Use scoped settings and verify actual elapsed time, error classification, rollback and connection replacement with a competing writer.

**Follow-ups:** Why also give connection acquisition its own budget? A request can wait for the pool before the server has started any transaction or statement timer.

**Primary reference:** [PostgreSQL 17 session and statement timeout settings](https://www.postgresql.org/docs/17/runtime-config-client.html#RUNTIME-CONFIG-CLIENT-STATEMENT).

---

**7. One Kafka partition feeds a disabled sink. How can the same consumer keep its other partitions moving?**

**Say aloud:** “A Kafka consumer polls records from assigned partitions. I would pause the affected partition from the consumer thread so later polls stop handing me more records from it. I would still poll regularly and keep processing unaffected partitions. Pausing applies to future delivery, so I must account for records already returned or assigned to workers. I would bound that outstanding work and commit only the next offset after the completed prefix for each partition. On reassignment I would reconstruct the pause decision from the current sink state and start from the committed position as appropriate. When the sink comes back, I would use a paced resume and measure processing against incoming traffic so a backlog cannot overwhelm it again.”

**Example:** Partition 4 was polled through offset 107, and offset 104 is its last contiguous success. Commit 105 for partition 4, even if 106 finished. Healthy partition 5 can advance independently.

**Deep dive / verification:** Kafka 4.0 pause does not change subscription or trigger a rebalance. Pause state does not carry through rebalances. Keep polling within the applicable interval and account for records returned before pausing. Test reassignment while paused, repeated input after a crash, and catch-up while new traffic continues. This plan assumes the fault can be isolated by partition.

**Follow-ups:** What if one disabled tenant shares a partition with healthy tenants? Pausing blocks that partition as a unit. Independent progress needs a deliberate design for durable handoff or routing, with its ordering and replay semantics defined.

**Primary reference:** [Kafka 4.0 KafkaConsumer poll, pause, and commit contracts](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html).

---

**8. A cached status page stays reassuring during a failed restoration. How should freshness be exposed?**

**Say aloud:** “I would distinguish an informational view from the live signal an operator uses to reopen traffic. A stale response is a cached response past its freshness window, and stale-if-error can let a cache serve one when contacting the origin fails. That may be reasonable for a public status summary if the displayed observation time and age are clear. A restoration check needs a current observation of the exact operation, so I would give it a separate endpoint with cache storage disabled and verify the policy at the edge. I would also make the rollout gate reject an observation that predates activation. I would test the failure path with a populated cache because a test against an empty cache misses this behavior.”

**Example:** A cache can serve a public report observed at 09:58 when the origin returns an error at 10:02. The 10:02 recovery decision requires a new operation result associated with that restore attempt.

**Deep dive / verification:** `stale-if-error` extends possible service of a stale response by a specified maximum beyond freshness for eligible errors. Check actual intermediary behavior and headers. A new response directive cannot remove responses already stored without contacting or purging the cache. Test failure and recovery through the same intermediary that production checks traverse.

**Follow-ups:** Can a response containing a recent timestamp still be unsuitable? Yes. The timestamp must describe the relevant operation and observation, and the test must run against the intended environment.

**Primary reference:** [RFC 5861 stale-if-error](https://www.rfc-editor.org/rfc/rfc5861#section-4), [RFC 9111 cache control](https://www.rfc-editor.org/rfc/rfc9111#section-5.2.2.5).

---

**9. OAuth token introspection is unavailable during rollback. Can a prior active result authorize a fresh request?**

**Say aloud:** “Token introspection asks the authorization server whether a token is active and returns metadata such as its scope. A cached active result is a past observation. If the issuer revokes the token during an outage, a resource server using the cached result may keep allowing it. For sensitive operations I would require the freshness the security policy specifies and deny access when that cannot be established. If policy explicitly permits a short cache for lower-risk requests, I would cap it by both token expiry and the approved revocation delay, and still apply the request's audience, scope and resource checks. I would distinguish a dependency error from an inactive token so callers and operators can react appropriately without relaxing access rules.”

**Example:** At 12:00:00 the resource server observes an active token expiring at 12:00:40. A 15-second cache cap ends at 12:00:15. A revocation at 12:00:03 can go unseen until that cached authorization evidence expires.

**Deep dive / verification:** Scope a cached result to its issuer and introspecting resource context, since an issuer can answer differently for different resources. Keep raw tokens out of logs and telemetry. Test expiry, revocation after a successful lookup, token reuse across resources and a genuine negative assertion versus a transport error.

**Follow-ups:** Can rolling back to the old endpoint automatically make this safe? Only if that endpoint enforces the applicable authorization policy and presents equally fresh evidence for the same action.

**Primary reference:** [RFC 7662 introspection response and caching trade-offs](https://www.rfc-editor.org/rfc/rfc7662#section-4).

---

**10. A brownout controller fails halfway through an experiment. How do you bound interruption without its stop command?**

**Say aloud:** “I would make each enforcement point carry an absolute expiry for the experiment revision. Requests outside the selected cohort keep normal routing. Inside it the gateway applies the interruption only while the revision is valid and the interval is active. A replica restarted near the end must use the original expiry, so it cannot restart the full experiment timer. I would budget for clock skew and fail back to the tested legacy route if the policy is absent, expired or too uncertain to enforce. I would still provide an early stop command with priority over activation. Finally I would check the restored route from a caller that actually used the old behavior, because restoring a routing policy cannot prove its backend or accepted writes are healthy.”

**Example:** Revision 27 interrupts one region from 10:00 to 10:05 UTC. A gateway restarts at 10:04:50 and enforces at most the remainder, within the agreed clock-skew bound. Failure of the controller does not renew the revision.

**Deep dive / verification:** Use a durable version and expiry plus a local monotonic elapsed timer to guard against backward wall-clock jumps after activation. Subtract a guard interval for known clock uncertainty when computing remaining time. Account for downstream propagation and in-flight work in the stated interruption limit. Prevent an outdated revision from overwriting an observed stop. Rehearse disconnected enforcement points, clock changes and lost in-flight responses.

**Follow-ups:** What if an isolated gateway misses the emergency stop? It can enforce until its existing expiry. A short renewable permission to enforce can limit that window further, at the cost of more frequent renewals. Cap all renewals at the original experiment expiry.

---

**11. How many unit-time recovery jobs can finish inside their allowed slots?**

Assume one worker, integer slots, and optional jobs. Each job occupies one slot and has an inclusive release slot and an exclusive deadline. Maximize the number of completed jobs. Inputs are valid and slot arithmetic fits in a Java `long`.

**Say aloud:** “I would sort the jobs by release slot and scan forward in time. At each slot I put all released jobs in a min-heap ordered by deadline, discard expired jobs, and run the remaining job with the earliest deadline. If nothing is available I jump to the next release rather than scanning an idle gap. The exchange argument is that an optimal schedule can be made to take the earliest deadline now. If it scheduled that job later, the job it placed now can move there because it was already released and its deadline is at least as late. If it omitted the earliest job, substituting that job now preserves the count. An idle slot can take a job moved from later, or improve a schedule that omitted it. This depends on each job consuming exactly one slot.”

**Example:** A can run in slots 0–2, B only in slot 0, and C only in slot 1. Schedule B, C, A at slots 0, 1, 2. Choosing A in slot 0 would lose B.

```text
sort jobs by release
while unread jobs or heap:
    if heap is empty:
        t = max(t, next release)
    add jobs released by t
    remove deadlines <= t
    if heap is nonempty:
        run heap.removeMin() at t
        t = t + 1
```

**Deep dive / verification:** Initialize `t` to the first release after handling empty input. Each job enters and leaves the heap once, so sorting and scheduling take `O(n log n)` time and `O(n)` extra space if input is copied. Use numeric comparators that avoid subtraction overflow. Verify against exhaustive schedules on small inputs with equal deadlines, expired queued jobs and wide idle gaps.

**Follow-ups:** What changes if jobs have different values? The exchange may reduce the total value. For a small explicit slot horizon, model feasible job-to-slot assignments as a weighted matching problem.

---

**12. After each status change, find the longest healthy run in an ordered fleet**

Assume a fixed order of service cells, where each cell is either healthy or disabled. Each update assigns one cell's health. Return the length of the longest contiguous healthy run after each update.

**Say aloud:** “A segment tree is a binary tree that stores summaries for contiguous parts of an array. For each segment I keep its length, the healthy run touching its left edge, the run touching its right edge, and the longest healthy run anywhere inside it. When merging two children, a best run either stays in one child or crosses their boundary, where it has the left suffix plus the right prefix. A parent prefix crosses the boundary only when the entire left child is healthy, and the suffix is symmetric. A status change resets one leaf and recomputes only its ancestors. I can therefore answer from the root immediately while supporting both disabling and restoring a cell.”

**Example:** The initial states are `[on, on, off, on]`. Restore cell 2 using zero-based indexing to get a run of four. Disable cell 1 next and the longest run has length two.

```text
p = L.prefix
if p == L.length:
    p = p + R.prefix
s = R.suffix
if s == R.length:
    s = s + L.suffix
cross = L.suffix + R.prefix
best = max(L.best, R.best, cross)
len = L.length + R.length
return (len, p, s, best)
```

**Deep dive / verification:** A healthy leaf has prefix, suffix and best equal to one. A disabled leaf has those counts at zero. Build in `O(n)` time and space, update in `O(log n)`, and read the answer in `O(1)`. Define the empty fleet's answer as zero and reject out-of-range updates. Compare every update with a linear scan, including updates at both boundaries and repeated assignments.

**Follow-ups:** How would you return the run itself with the leftmost tie break? Store the best run's start and length. For a crossing run compute the start from the boundary and left suffix, then compare starts when lengths match.

---

**Topic coverage:** Java configuration parsing, fair permits, JVM name resolution, Spring Boot readiness, Hibernate cache-aware checks, PostgreSQL timeouts, Kafka partition control, HTTP freshness, OAuth outage behavior, bounded experiments, and two recovery-themed coding exercises.

**Next set:** Practise handling work that accumulated while a feature was unavailable, including customer-visible reconciliation, catch-up budgets and deciding when older results must be recomputed.
