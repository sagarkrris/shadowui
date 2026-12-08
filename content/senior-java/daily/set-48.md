# Set 48 — Evidence for retiring compatibility paths

4 December 2026 · S48-Q01–S48-Q12

Assume Java 21 without preview features, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, and Apache Kafka 4.0 where named. A compatibility path keeps an older client or stored representation working during a migration. The service scenarios are illustrative. The coding exercises use pseudocode.

**1. An API issues lowercase hex IDs. How would you tell whether callers still need uppercase input?**

**Say aloud:** “Hexadecimal represents each byte as two digits. Java's HexFormat can emit lowercase while still accepting uppercase digits when it parses. Once I decode an identifier, its bytes alone cannot tell me which spelling the caller sent. I would first confirm that the contract treats the decoded bytes as the identity and that the new spelling rule is lowercase ASCII at a fixed length. Then I would classify the validated input before discarding its spelling. I would count well-formed noncanonical IDs separately from malformed requests and never log the ID itself. I would keep existing inputs working while I measure and migrate callers. When I enforce the new rule, I would test both the transport boundary and client-generated requests.”

**Example:** `a10f` and `A10F` are the same two bytes. `a10` is malformed. The lowercase formatter produces `a10f` for either valid input, so counting uppercase after formatting yields zero by construction.

**Deep dive / verification:** Checking the expected length before parsing bounds work for fixed-width IDs. For variable-length inputs, parsing and canonical comparison are linear in input length and formatting allocates a second string. Test mixed case, incorrect width, separators and non-ASCII lookalikes. If text is covered by a signature, verify the original signing representation according to the protocol.

**Follow-ups:** Would calling `withLowerCase()` enforce lowercase input? It controls the formatter's output. Parsing still accepts ASCII hex digits of either case.

**Primary reference:** [Java 21 HexFormat parsing and formatting](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/HexFormat.html).

---

**2. Two collectors scrape a Java compatibility counter. Why can an exact atomic reset still undercount old-client traffic?**

**Say aloud:** “An atomic operation appears to happen at one point relative to other operations on the same counter. In one JVM, getAndSet can divide increments into disjoint intervals. It also means whichever collector reads first takes the accumulated count. The other collector sees only later increments, and a response lost after resetting can lose a whole interval from the monitoring system's view. I would export a cumulative value without resetting it on read. I would group samples by process incarnation, which changes at restart, deduplicate overlapping collector observations, and compute differences within one incarnation. That lets a later successful scrape recover the count across a short scrape gap while the process survives. I would flag lost final samples and missing instances before interpreting a reported zero.”

**Example:** The counter rises from 31 to 38. Collector A receives 38 and B receives 38, so the service observed seven new calls, even if both collectors forward samples. With reset-on-read, a dropped reply containing seven can leave only zero visible.

**Deep dive / verification:** `AtomicLong` gives an exact snapshot of one in-process value and contended updates can cost throughput. Track scrape freshness, known process coverage, and counter rollover or restart boundaries. Test redundant collectors, out-of-order arrivals and termination between scrapes. Use a durable event source if missing increments at a crash is unacceptable.

**Follow-ups:** Would a cumulative counter recover increments after a crash between scrapes? Only increments already observed or durably recorded survive that boundary.

**Primary reference:** [Java 21 AtomicLong atomic operations](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicLong.html).

---

**3. The deployed Java distribution passes a deprecation scan. What evidence is still missing before a runtime upgrade?**

**Say aloud:** “I would start by asking what was scanned and against which Java release. Jdeprscan is a JDK tool that looks for deprecated Java SE APIs in compiled classes. I would give it the actual runtime class path and scan the application and deployed dependency artifacts, including optional plugin artifacts separately. I would investigate scanner errors and distinguish every deprecation from the subset marked for removal. I would then run the shipped distribution on the target JDK with representative plugin loading, configuration and integration tests. A static scan can miss reflective calls where the method name comes from configuration, and it does not report deprecation defined by a third-party library. For a rarely exercised scheduled job, I would explicitly invoke it during the upgrade test.”

**Example:** A checked JAR directly calls a Java SE API, while a separately shipped maintenance plugin resolves a method from a string. Scan both artifacts and exercise the maintenance operation on the candidate JDK.

**Deep dive / verification:** Inventory nested library JARs inside a packaged distribution and scan the actual classes with dependencies resolvable. Include a fixture with a known deprecated Java SE call to verify the scan setup. Launch with real plugin selection and classify linkage errors, reflective-access failures and application behavior separately.

**Follow-ups:** Does `--for-removal` tell you which release will delete an API? It filters to APIs marked for removal in the selected release's deprecation data. Verify actual availability on the target JDK.

**Primary reference:** [Java 21 jdeprscan command and release options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jdeprscan.html).

---

**4. A Spring Boot compatibility bean still appears in one region. How do you prove which configuration path selected it?**

**Say aloud:** “A bean is an object managed by the Spring application context. A condition can decide at startup whether the configuration that registers it applies. I would get the condition evaluation report from the affected instance through an authorized management path, then confirm which bean the relevant caller actually received. I would compare effective deployment settings with the condition, including what happens when the property is missing. In Boot, ConditionalOnProperty with no explicit expected value accepts a present value other than false, so an unexpected spelling may still activate it. I would give the flag explicit true and missing-value semantics and test real configuration inputs. I would measure actual legacy decisions separately because an instantiated bean can remain idle.”

**Example:** The default `@ConditionalOnProperty(name = "rates.legacy")` matches `rates.legacy=disabled`. An explicit `havingValue = "true"` with `matchIfMissing = false` makes that string fail the match.

**Deep dive / verification:** Test absent, true, false and malformed settings with the actual context. If a malformed setting should fail startup, validate configuration separately. Include another candidate provider and check which implementation the caller uses. An Actuator condition report explains registration outcomes and belongs behind authorized access.

**Follow-ups:** Does updating a deployment variable immediately reevaluate this condition? In the assumed ordinary Boot application lifecycle, registration is evaluated when building the context. Verify the replacement instances after restart.

**Primary references:** [Spring Boot 3.5 ConditionalOnProperty](https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/autoconfigure/condition/ConditionalOnProperty.html), [Spring Boot 3.5 conditions report](https://docs.spring.io/spring-boot/3.5/api/rest/actuator/conditions.html).

---

**5. A field has disappeared from live Hibernate reads. Can you also remove it from the audit schema?**

**Say aloud:** “Hibernate Envers can store revisions of audited entities in separate tables. An audit revision is a historical point used to query audited state. I would inventory the live mapping, the audit mapping, reports and backup restores as separate consumers. In this example the retired field records a fee category as it was at the time, so the current category cannot be used to reconstruct older decisions. I would define which historical values have to remain readable and which software will read them. That might mean keeping an explicit historical representation after removing the field from live state. I would test a report across revisions on both sides of the migration and restore an old backup in isolation. A successful query of today's entity only covers today's mapping.”

**Example:** Revision 42 contains `fee_band = "B"`; the current fee model uses numeric rates. A report for revision 42 needs the original category. Retaining only the current rate cannot recover it.

**Deep dive / verification:** Keeping a column alone does not give a newer entity class a field to read it into. Give the historical reader a maintained mapping or a separately verified archive. Check deleted revisions, fields missing from older history and restore portability. Keeping a second reader adds maintenance, while exporting history adds a migration and verification step.

**Follow-ups:** Can testing an Envers lookup certify every historical writer? It certifies the tested path and revisions. Inventory jobs and direct SQL separately, and verify that their changes are captured when the history contract requires them.

**Primary reference:** [Hibernate ORM 6.6 Envers quickstart](https://docs.hibernate.org/orm/6.6/quickstart/html_single/).

---

**6. PostgreSQL shows no recent statement using a retiring column. What would you check before relying on that result?**

**Say aloud:** “Pg_stat_statements aggregates executions for normalized statements, which means values such as literal parameters may be grouped together. It provides a bounded record of what the server tracked. I would record when the tracked entries started, global resets, and whether entries were evicted. I would confirm that the relevant databases, roles, replicas and nested SQL are covered. A pool attached to another server or a job that only runs at quarter end can escape the window. I would combine this evidence with an inventory of database objects and deployed queries, then test removing the column against a representative schema copy. If the coverage has a gap, I would describe the result as inconclusive and close the gap before proceeding.”

**Example:** A report connects to a read replica twice a month. The primary's seven-day statement snapshot contains no match. Query observations from that primary cannot establish that the report has migrated.

**Deep dive / verification:** PostgreSQL 17 provides entry `stats_since` and module-level `stats_reset` and `dealloc`. A selective reset may leave the global reset timestamp unchanged. With top-level tracking, an outer function call can hide its nested statement from the view. A catalog dependency or replayed query can provide evidence outside the observation window.

**Follow-ups:** Can you grep query text for the column name and call the inventory complete? A view, wildcard projection, or another read path can depend on the column without naming it in the matching statement.

**Primary reference:** [PostgreSQL 17 pg_stat_statements tracking and reset semantics](https://www.postgresql.org/docs/17/pgstatstatements.html).

---

**7. Kafka shows zero lag on an old topic. Is that enough evidence to retire it?**

**Say aloud:** “Kafka consumer lag is a distance between a consumer position, commonly a group's committed offset in an operator view, and the partition end reported for that comparison. Zero answers a narrow progress question about that group. A scheduled job may be absent now and still need data the next time it runs. I would check group membership and state, map groups and direct consumers to owners, and check producer use, cross-cluster copies and replay procedures. I would observe a window that spans the slowest expected clients and rehearse their startup against the replacement topic. Finally I would confirm who can still read or write the old topic and prove that historical reads have an alternative. I would keep time to reverse the cutover before removing retained data.”

**Example:** The steady consumer caught up, but a monthly compliance exporter opens the old topic and reads an archived offset range. Its planned replay is still a dependency even when the steady group shows zero lag.

**Deep dive / verification:** Check all partitions and follow up on missing committed offsets or empty groups. Kafka's group views can show offset progress, active members and state, while independently managed consumers and externally archived checkpoints require separate discovery. A restart rehearsal should verify outputs, permissions and behavior when a needed source offset is unavailable.

**Follow-ups:** Is an empty membership list proof that nobody can read the topic? It describes the selected group's current membership. Another group or a consumer using manual partition assignment can still read it.

**Primary reference:** [Kafka 4.0 consumer group operations](https://kafka.apache.org/40/operations/basic-kafka-operations/#managing-consumer-groups).

---

**8. What should a Java API send before shutting down an older endpoint?**

**Say aloud:** “I would distinguish the date when clients should stop adopting an endpoint from the date when we expect it to stop responding normally. Deprecation is a response field for the first kind of signal, with a structured date. Sunset supplies the expected retirement time using an HTTP date. I would keep serving the promised behavior during the migration, add a link to migration instructions and notify owners of known clients directly. I would check the headers through gateways and caches as well as at the origin and test that old clients still handle the response. At cutover I would choose and document the final status. I would avoid an automatic redirect if the replacement changes request or response semantics.”

**Example:** Send `Deprecation: @1796342400` for December 4, 2026 at midnight UTC and `Sunset: Fri, 05 Mar 2027 00:00:00 GMT` for the later retirement date. A link with relation `deprecation` points to migration instructions.

**Deep dive / verification:** Generate and test both header values against their distinct grammars. When using both fields, the sunset timestamp must be at or after deprecation. Measure route usage by authenticated client cohort where available. A client might ignore both fields, so separate communication and monitored migration remain necessary.

**Follow-ups:** Do these headers set an HTTP cache freshness limit? They communicate lifecycle dates. Apply explicit cache directives for freshness.

**Primary references:** [RFC 9745 Deprecation](https://www.ietf.org/rfc/rfc9745.txt), [RFC 8594 Sunset](https://www.ietf.org/rfc/rfc8594.txt).

---

**9. An encryption key is no longer used for new writes. What would you require before deleting it?**

**Say aloud:** “With envelope encryption, a data key encrypts the content and a key management service key protects the data key. After rotating the write path, old protected data keys can still require the earlier service key. I would inventory active objects, retained snapshots, archives and restores that refer to it, including copies outside the live region. I would rewrap surviving data keys, meaning protect them under the replacement key, or retain restricted decrypt access until those artifacts expire. Then I would run a restore and read representative data from each retained storage class under the planned permissions. For a standard symmetric customer-managed AWS KMS key, deletion is irreversible. I would require explicit ownership and an approved recovery plan before taking that step.”

**Example:** Live objects use key B, but a retained month-end snapshot contains data keys wrapped by key A. A successful live read under B proves nothing about that snapshot's ability to restore after A is deleted.

**Deep dive / verification:** Preserve the encryption context expected for each object and verify durable metadata points to the correct wrapped data key. If old backups are immutable, validate remaining retention and decrypt access. For the assumed KMS key type, reversible disablement can be rehearsed in an isolated environment. Repeat restores after changing grants or cross-account access.

**Follow-ups:** Is a week with no decrypt calls enough? Logs cover observed calls in that week. Restores can be infrequent and local caches may hide a dependency.

**Primary reference:** [AWS KMS key deletion lifecycle](https://docs.aws.amazon.com/kms/latest/developerguide/deleting-keys.html).

---

**10. A retirement canary reports zero failures. What can you infer from that number?**

**Say aloud:** “I first define a trial as an eligible opportunity to exercise the retiring dependency. If I observe zero failures in independent trials with the same failure probability, a one-sided 95 percent upper confidence bound is one minus 0.05 raised to the power one over the trial count. For a reasonably large count it is about three divided by that count. Three thousand valid trials with zero failures give an upper bound of about one in a thousand under that model. Three thousand retries from one happy client may tell me very little about other clients. I would report who had a chance to fail, which cohorts were absent, and whether the failure detector worked. I would separately exercise infrequent clients before using a canary to support removal.”

**Example:** Three thousand web calls never reach the old reconciliation API. For that dependency they contribute zero eligible trials. Simulated failures on an exercised retirement path can verify that the detector would actually record a failure.

**Deep dive / verification:** For a fixed independent sample with a common probability `p`, the chance of zero failures is `(1 - p)^n`. Solve for that chance equaling 0.05. For zero trials there is no bound from this calculation. Correlated requests, silent failures, mixed populations and repeated looks can invalidate a naïve interpretation.

**Follow-ups:** Does this imply a 95 percent probability that the true failure rate is below the result? The frequentist confidence level describes the long-run coverage of the procedure under its assumptions.

**Primary reference:** [Hanley and Lippman-Hand, Interpreting Zero Numerators](https://jhanley.biostat.mcgill.ca/Reprints/If_Nothing_Goes_1983.pdf).

---

**11. How can you count keys under a retiring prefix in a sorted Java inventory without scanning its matches?**

**Say aloud:** “I would use two binary searches over a random-access array ordered by Java String's natural comparison. A lower bound is the first index whose key is greater than or equal to a search key. The first search uses the requested prefix. To form the exclusive upper bound, I walk backward over trailing maximum UTF-16 code units, increment the first unit that can increase, and cut off everything after it. The next prefix boundary comes after every matching key, including extensions. The count is the difference between the two indexes. If the prefix is empty or all its units are maximum, I use the array end as the upper boundary. This also counts repeated keys individually.”

**Example:** In `["cfg", "cfg.a", "cfg.b", "cfh", "old"]`, prefix `cfg` starts at index 0. The upper candidate is `cfh` at index 3, so the count is 3.

```text
start = lowerBound(keys, p)
i = p.length - 1
while i >= 0 and p[i] == MAX_CHAR:
    i -= 1
end = keys.length
if i >= 0:
    unit = nextUnit(p[i])
    upper = p[0:i] + unit
    end = lowerBound(keys, upper)
return end - start
```

**Deep dive / verification:** With prefix length `m` and `n` keys, the worst case is `O(m + (m + 1) log(n + 1))` time and `O(m)` extra space. `nextUnit` returns a single UTF-16 unit, such as `(char) (unit + 1)` in Java. The synthesized upper key is local to comparison and may contain an unpaired surrogate, which Java strings can represent. Verify against a linear `startsWith` count, including empty inputs, duplicate strings, trailing maximum units and supplementary characters.

**Follow-ups:** Can a locale-aware database index use the same sentinel? Only if its ordering and prefix semantics support the same range proof. This construction assumes unsigned UTF-16 code-unit order.

**Primary reference:** [Java 21 String comparison and prefix semantics](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html).

---

**12. Which smallest group of replay fixtures covers every required client cohort?**

**Say aloud:** “I would model each required cohort as one bit and each replay fixture as the set of bits it covers. I assume a small number of cohorts and that every fixture costs one. I would use dynamic programming, which stores the best answer for each intermediate state. The state is the coverage mask, and the value is the fewest fixtures needed to reach it. For each fixture I copy the previous row to preserve skipping it, then try adding it to every reachable previous state by taking the bitwise OR. The full mask's value is the minimum, or unreachable if no combination covers everyone. To return fixture IDs, I would retain decisions by row. For many cohorts I would change approaches because the state count grows exponentially.”

**Example:** The required cohorts are Web, Mobile, and Batch. Fixtures cover `{Web, Mobile}`, `{Batch}`, and `{Mobile}`. The first two together cover all three with two fixtures.

```text
best = array of INF for all masks
best[0] = 0
for bits in fixtures:
    next = copy(best)
    for m in reachable(best):
        u = m OR bits
        cost = best[m] + 1
        if cost < next[u]:
            next[u] = cost
    best = next
return best[fullMask]
```

**Deep dive / verification:** With `k` cohorts and `f` fixtures, value-only dynamic programming costs `O((f + 1) 2^k)` time and `O(2^k)` space. Saving all rows for reconstruction costs `O((f + 1) 2^k)` space. Cap `k` before doing Java shifts or allocating arrays, avoid adding to the unreachable sentinel, and mask out unrequired cohorts. Verify against exhaustive subset enumeration on small inputs, including empty requirements, missing cohorts and duplicate fixture coverage.

**Follow-ups:** Can a fixture have a different cost? Yes. Add its nonnegative cost in the take transition, use a sufficiently large numeric type, and preserve the sentinel safely. The answer then minimizes total cost.

---

**Topic coverage:** Canonical Java input, concurrent counter observation, JDK upgrade evidence, Spring Boot condition outcomes, Hibernate audit revisions, PostgreSQL observation limits, Kafka topic retirement, HTTP lifecycle signals, encryption-key dependencies, zero-failure inference, prefix search, and coverage optimization.

**Next set:** Build on retirement evidence with brownout controls, which deliberately interrupt a legacy path for a bounded interval, and practice restoring service after a dependency missed during migration reappears.
