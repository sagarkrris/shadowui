# Set 41 — Tenant isolation, queue tracing, and policy history

26 November 2026 · S41-Q01–S41-Q12

Assume Java 21, Jakarta Persistence 3.2, Spring Security 6.5 in servlet mode, PostgreSQL 17, Kafka 4.0, W3C Trace Context Level 1, and OpenTelemetry messaging semantic conventions 1.45.0 where applicable. A tenant is a customer or organizational boundary within a shared system. The examples are original design sketches and algorithm traces. Practise each spoken answer in 45–90 seconds, then explain how you would test it.

**1. Two tenants use the same document number. How would you make a cross-tenant attachment reference impossible at the database boundary?**

**Say aloud:** “I would make the tenant part of the document’s identity when document numbers are allocated independently by tenant. Each document has a primary key made of tenant ID and document number. The attachment carries both fields and references that exact pair with one foreign key. Two separate foreign keys would only establish that each value exists somewhere. Mapping both fields in the Jakarta Persistence identity and association keeps application lookups aligned with the schema. The database can then reject inconsistent relationships even when a background import bypasses the normal service. The wider keys cost index space and complicate migration. I would test colliding document numbers, a missing parent in the attachment’s tenant, and an attachment with an absent tenant field.”

**Example:**

```text
Documents: (Orchid, 7), (Pine, 7), (Pine, 9)
Attachment (Orchid, 7) references Orchid's document.
Attachment (Orchid, 9) is rejected even though (Pine, 9) exists.
```

**Deep dive / verification:** Make both child reference columns non-null for a required association. PostgreSQL's default composite foreign-key matching can skip the check when a referencing column is null. If using an embedded primary key in JPA, define equality and hash code for both components. A foreign key validates relationships. An independent authorization check must establish which tenant the caller may act for.

**Follow-ups:** What if documents already have globally unique surrogate IDs? Keep the surrogate and enforce a unique parent pair of tenant and surrogate ID if the child stores its tenant independently. The composite reference checks that those two stored claims agree.

**Primary references:** [PostgreSQL 17 foreign keys](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK) and [Jakarta Persistence 3.2, primary keys and entity identity](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2).

---

**2. A Spring resource server authenticates a user who administers one tenant and reads another. How should it represent authority?**

**Say aloud:** “An authority is a permission the application can check. If a user is an administrator for Orchid and a reader for Pine, flattening the claims into a global administrator flag loses the scope. I would authenticate the token, resolve the target tenant from the resource using server-owned data, and check that the user has the required action for that tenant. Spring Security can customize how JWT claims become authorities, but converting a claim alone gives no resource-level check. I would model tenant and permission together, either in a typed principal or in an authoritative membership lookup. I would test the same principal, action, and local document number against both tenants and verify that changing the URL tenant never changes ownership.”

**Example:**

```text
Authenticated memberships: Orchid → administer, Pine → read
Delete Orchid document 7 → eligible subject to object policy.
Delete Pine document 7   → denied.
```

**Deep dive / verification:** Define an issuer-specific claim schema and reject ambiguous membership claims. Use a canonical internal tenant identity to join token memberships and stored resources. The role-to-action mapping needs a default-deny case for unknown actions. When membership comes from a token, changes may take effect only as quickly as the configured token and decision freshness policy.

**Follow-ups:** Is a tenant-qualified authority sufficient by itself? It establishes the action for one tenant. A resource with more restrictive ownership or classification still requires its own check.

**Primary reference:** [Spring Security 6.5 JWT authority extraction](https://docs.spring.io/spring-security/reference/6.5/servlet/oauth2/resource-server/jwt.html).

---

**3. Sharing is optional in a tenant-scoped JPA search. How would you compose the filters so each result stays scoped?**

**Say aloud:** “I would write the access rule as a truth table before building a dynamic query. In this screen the document must belong to the active tenant, and the requester must either own it or hold an explicit share within that tenant. I would build one top-level conjunction, which means both parts must be true, and put the ownership and sharing alternatives together inside it. In Criteria API terms that is an outer and with an inner or. An existence check tied to the current document can represent shares without returning the same document once per matching row. I would run integration tests with two tenants, colliding local identifiers, no shares, and several matching shares, then check both the result list and the pagination count.”

**Example:**

```text
tenantMatches AND (requesterOwns OR matchingShareExists)
The share matches the document's tenant and local ID plus the requester ID.
Two matching share rows still yield one document when using EXISTS.
```

**Deep dive / verification:** Start with the mandatory scope every time and apply optional user filters within it. A later call to CriteriaQuery.where replaces the previous restrictions, so compose the complete predicate before setting it. Put the same eligibility rule in the count query. Compare returned IDs, total counts, and page boundaries against a small expected dataset.

**Follow-ups:** What if sharing is disabled for a tenant? Substitute a false predicate for the sharing branch. The tenant and ownership requirements still apply.

**Primary reference:** [Jakarta Persistence 3.2, Criteria API restrictions and subqueries](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2).

---

**4. A batch policy check straddles the moment a grant expires. Should every item use its own timestamp?**

**Say aloud:** “I would first distinguish the time of the decision from the time of the protected effect. If the decision promises one answer for a batch evaluated as of a single moment, I would capture an instant once at the evaluator boundary and pass it to every rule. For a half-open grant window the start is included and the end is excluded. That produces consistent results when two items encounter the same grant during the expiry boundary. It also means a slow evaluation can return a decision based on an earlier instant, so the effect may need a separate deadline or recheck. I would use an injected Java Clock and verify just before expiry, exactly at expiry, and a batch that crosses it.”

**Example:**

```text
Grant is valid during [12:00:00Z, 12:01:00Z).
Batch as-of instant is 12:00:59Z, so both items use that instant.
A separate decision taken at 12:01:00Z treats the grant as expired.
```

**Deep dive / verification:** Bind the decision time to the relevant policy and membership reads if the contract calls for one coherent snapshot. One captured instant cannot make independently changing stores consistent. Use authoritative wall-clock time for a calendar expiry and a monotonic elapsed-time measurement for an evaluator's local execution budget.

**Follow-ups:** Can a client supply the instant? For a privileged historical query, an as-of time can be an input. For live enforcement, the service must choose and validate its own decision time.

**Primary references:** [Java 21 Clock](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/time/Clock.html) and [Java 21 System.nanoTime](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/System.html#nanoTime()).

---

**5. A Kafka consumer processes a batch originating from three unrelated requests. How should the trace show all three causes?**

**Say aloud:** “A span describes one operation in a distributed trace. It can have one parent, and it can carry links to other span contexts. With one consumer operation processing three independently published messages, I would create a processing span and link it to each available message creation context. If the service already has an appropriate ambient parent, the links can still record those message causes. Choosing the first message as the only parent would hide the other relationships. I would use per-message child operations when individual outcomes matter, with the corresponding message links where useful. Links and spans add telemetry volume, so I would inspect a test exporter with several producers, a missing context, and a batch exceeding the link budget.”

**Example:**

```text
Batch process span P links to producer contexts A, B, and C.
B has a parsing error. Record its scoped outcome separately.
A message with no valid context still receives ordinary processing.
```

**Deep dive / verification:** Distinguish fetching messages from processing them. Attach links at span creation so a sampler can consider them. Validate whatever link limits the configured SDK and exporter actually enforce. A batch span can show joint work, while a durable per-message outcome remains necessary for operational accounting.

**Follow-ups:** Can single-message processing use the creation context as parent? The messaging conventions permit this in a single-message scenario. Account for any existing ambient context and document the convention used by the deployment.

**Primary references:** [OpenTelemetry messaging span conventions](https://opentelemetry.io/docs/specs/semconv/messaging/messaging-spans/) and [OpenTelemetry trace API](https://opentelemetry.io/docs/specs/otel/trace/api/).

---

**6. A queued command includes tracing baggage with a tenant name. Which parts belong in authorization and which belong in observability?**

**Say aloud:** “Baggage carries key-value context downstream for observability. A client or intermediary can influence it, so a tenant value in baggage cannot establish who may act for that tenant. For a queued operation, I would derive authorization from the validated command and the policy inputs owned by the service. I would propagate only approved trace fields from the trust boundary and keep sensitive values out of baggage. Where an external boundary requires separation, the service can drop baggage and restart or sanitize trace context according to its telemetry policy. I would verify that changing baggage leaves the decision unchanged and that calls to an external telemetry or business endpoint do not receive private tenant information.”

**Example:**

```text
Trusted job record: tenant=Orchid, command=91
Incoming baggage: tenant=Pine
Authorization uses the job's validated Orchid scope.
Outbound propagation omits the unapproved tenant field.
```

**Deep dive / verification:** A trace ID correlates observations and can be absent. Keep it outside the permission and deduplication keys. Test the actual propagator and outbound client because automatic instrumentation may inject baggage into a request. Apply redaction before export and design operational logs so they remain useful after sensitive fields are removed.

**Follow-ups:** Can logs include a tenant identifier? Use only an approved identifier under the relevant retention and access rules. Where appropriate, link logs to a restricted job record rather than propagating a readable customer name.

**Primary references:** [OpenTelemetry baggage](https://opentelemetry.io/docs/concepts/signals/baggage/) and [W3C Trace Context, security and privacy](https://www.w3.org/TR/trace-context/).

---

**7. A queued operation fails hours after its producer trace was sampled out. Can tail sampling recover the cause?**

**Say aloud:** “Head sampling decides early whether to keep telemetry, typically before the outcome is known. Tail sampling delays the retention decision so exported errors or slow operations can influence it. A downstream tail sampler cannot reconstruct spans that were dropped upstream, and a queue delay of several hours can exceed its decision window. I would trace each consumer attempt as its own operation and link it to the available producer context. For work that must be diagnosable, I would also persist a scoped command ID and operational outcomes independently of sampling. This trades one giant trace for independently inspectable attempts and a durable history. I would test an unsampled producer, delayed consumption, and a failed retry under the actual sampling configuration.”

**Example:**

```text
Producer span is dropped at 09:00. Its context identifies the attempted link.
Consumer starts a new attempt trace at 13:00 and records a timeout.
A retained attempt trace links to the missing span. The job record tracks both stages.
```

**Deep dive / verification:** A span link may point to a context with no retained span, and the producer may supply no usable context at all. Configure the consumer sampling strategy explicitly if a new attempt trace should have an independent retention decision. Tail sampling requires enough memory and trace routing for its observation window. Verify correlation when attempt traces are dropped as well.

**Follow-ups:** Is sampling every error enough? It helps with observed failures, but a job that never starts emits no processing error span. Use durable job state or queue age to detect missing progress.

**Primary references:** [OpenTelemetry sampling](https://opentelemetry.io/docs/concepts/sampling/) and [OpenTelemetry messaging span conventions](https://opentelemetry.io/docs/specs/semconv/messaging/messaging-spans/).

---

**8. A dashboard shows healthy processing spans while commands wait for minutes. Where would you measure the delay?**

**Say aloud:** “Processing duration starts when a worker begins, so it can stay low while a backlog grows. I would measure the wait from durable admission to the start of execution separately from the time spent executing. For work with deliberate retry delays, I would also measure from the time the retry became eligible. A histogram records the distribution of observed durations and an oldest-eligible-age signal covers work that has not started yet. Within one process I can use a monotonic clock for elapsed measurements. Across processes I would document the clock-skew budget and where timestamps originate. I would hold the consumer while publishing a test backlog and verify that wait and backlog age increase even though processing stays fast.”

**Example:**

```text
Job accepted at 10:00:00. Worker starts at 10:02:00.
Execution finishes 40 ms later.
Queue wait is about 120 s, subject to cross-host clock accuracy.
```

**Deep dive / verification:** A sample of completed traces can miss a stalled or never-started job. Bound metric dimensions by stable fields such as queue and priority. Put command IDs on restricted diagnostic events rather than assigning a metric series to each command. Count missing timestamps and investigate negative observed ages instead of silently treating them as accurate.

**Follow-ups:** Does Kafka offset lag measure elapsed wait? It measures a difference in log position under a particular lag definition. Two partitions with equal offset lag can have very different oldest message ages.

**Primary references:** [OpenTelemetry metrics](https://opentelemetry.io/docs/concepts/signals/metrics/), [OpenTelemetry sampling](https://opentelemetry.io/docs/concepts/sampling/), [Kafka 4.0 consumer lag API](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html), and [Java 21 elapsed-time measurement](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/System.html#nanoTime()).

---

**9. A grant is backdated after a decision was made. How would you answer what was effective then and what the evaluator knew then?**

**Say aloud:** “I would separate valid time from recorded time. Valid time says when a grant applies in the business domain. Recorded time says when that version of the fact became available in the authority's history. If a grant recorded Friday is effective from Monday, the corrected view of Wednesday can include it while a reconstruction using Wednesday's recorded cutoff excludes it. I would keep both dimensions and record the actual published revision used by the evaluator. An older version remains queryable after a correction, and the new assertion owns a new recorded interval. The extra history costs storage and more careful queries. I would test the same valid instant at two recorded cutoffs and also test the exact correction boundary.”

**Example:**

```text
Wednesday: published revision 18 has no grant.
Friday: revision 19 adds a grant effective from Monday.
Wednesday under revision 18 → no grant.
Wednesday under revision 19 → grant applies to that valid time.
```

**Deep dive / verification:** Use a trustworthy publication order. A wall-clock value written before transaction commit does not automatically encode reader visibility. PostgreSQL range types can represent half-open time and revision windows. In a model requiring one fact per key at a pair of coordinates, reject two versions of that key only when their valid windows overlap and their recorded windows also overlap. Recovering an actual decision additionally requires the evaluated inputs and policy.

**Follow-ups:** When can the history be compacted? When the retention and evidence contract permits losing detail for the specified interval. A latest-only projection can be rebuilt separately from the retained history.

**Primary reference:** [PostgreSQL 17 range types and exclusion constraints](https://www.postgresql.org/docs/17/rangetypes.html).

---

**10. An audit record contains a policy revision and a decision. How would you make a disputed decision reproducible months later?**

**Say aloud:** “I would treat replay as evaluation of a closed set of inputs. A policy revision identifies logic, but the result can also depend on group membership, resource facts, the effective time, and even the evaluator version. At decision time I would record an immutable manifest that identifies those versions and binds them to the decision. Where policy reads an external dependency, I would capture the returned fact or retain a version that can be retrieved later. Replay uses the retained inputs without live lookups and reports missing evidence explicitly. This costs storage and raises retention and privacy questions, so I would minimize and restrict retained facts. I would change a dependency after recording a test decision and verify replay still returns the original result.”

**Example:**

```text
Decision 440: policy=18, evaluator=5, membership=77, resource=22,
business instant=12:00Z, original outcome=deny.
Membership advances to 78. Replay still loads version 77.
```

**Deep dive / verification:** Bind references to immutable content so a mutable label cannot select new bytes. If input capture spans independent stores, record what each read actually returned and avoid claiming cross-store snapshot consistency without a protocol that ensures it. A digest can help verify retained bytes. Re-evaluation still requires the bytes or equivalent facts.

**Follow-ups:** How do you report a replay mismatch? Preserve the original record. State whether replay differed with all inputs present or was inconclusive because evidence was missing or incompatible.

**Primary reference:** [W3C PROV data model](https://www.w3.org/TR/prov-dm/), for representing the entities and activities involved in a decision. The manifest here is an application design.

---

**11. Given a tenant's published changes, find the policy visible at a requested revision without scanning its history.**

**Say aloud:** “This is a predecessor lookup. For each tenant I keep an ordered map from revision to policy state. Java's NavigableMap floor entry gives the greatest revision less than or equal to the requested revision. With a TreeMap, the lookup walks a balanced tree, so it takes logarithmic time in the number of changes for that tenant. The selected record can be an explicit removal marker, which means the policy is absent at that point. I would preserve that marker to avoid finding a deleted policy. A missing predecessor means the key had no known version, and requests older than retained history need a separate outcome. I would test exact revisions, gaps, removal, re-creation, and two tenants with equal revisions.”

**Example:**

```text
Orchid changes: 4 → A, 9 → REMOVED, 12 → B.
Request 8 selects A. Request 9 selects REMOVED.
Request 11 still selects REMOVED. Request 12 selects B.
```

**Deep dive / verification:** Assume each map entry is a complete state or durable reference for that key. If events only contain deltas, use snapshots plus bounded replay instead. Build a stable read-only history or synchronize mutation and reads. TreeMap supplies no concurrent read/write guarantee. Register each revision once, and reject conflicting values for the same key and revision.

**Follow-ups:** What if an immutable history already arrives sorted? Parallel arrays of revisions and states plus binary search provide the same logarithmic lookup and typically lower per-entry overhead. Incremental inserts into arrays can be expensive.

**Primary references:** [Java 21 NavigableMap.floorEntry](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/NavigableMap.html#floorEntry(K)) and [Java 21 TreeMap](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/TreeMap.html).

---

**12. Find every time window where two policy decision histories disagree. How do you compare them in one pass?**

**Say aloud:** “I would represent each history as sorted change points, with a known initial outcome and a new value effective at each change time. I keep one cursor and the current outcome for each history. The earlier next change bounds the current segment, capped by the query end. On that segment both outcomes are constant, so I report it only if they differ. At the boundary I apply every change at that time before deciding the next segment. I merge adjacent disagreement segments when the output only needs the disagreement windows. Each cursor advances once per change, so runtime is linear in the two input sizes, with constant working space excluding output. I would test simultaneous changes, empty histories, and a mismatch that lasts until the query ends.”

**Example:**

```text
Window [0, 10); both histories start DENY.
Old changes: 2 → ALLOW, 8 → DENY.
New changes: 4 → ALLOW, 6 → DENY.
Disagreement windows: [2, 4) and [6, 8).
```

**Deep dive / verification:** Assume strictly increasing timestamps per history and inputs normalized to the query window. For raw input, consume changes at or before the start to establish the initial values and reject ties without a defined intra-history ordering. Exclude changes at the end boundary and never emit zero-length intervals. Compare the merge against an instant-by-instant oracle on small integer windows.

**Follow-ups:** What if one history has a gap with missing evidence? Represent unknown as a separate state and return indeterminate coverage for that span. A comparison must distinguish uncertainty from a confirmed difference.

**Coverage** · Tenant-scoped identity, Spring authorities, Criteria predicates, expiry semantics, trace links and baggage, sampling delayed attempts, queue wait, historical facts, deterministic replay, predecessor lookup, and timeline comparison.

**Next set** · Build on queue measurements and history retention with event-time completeness, replay isolation, and recovery when downstream work only partially succeeds.
