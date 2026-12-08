# Set 47 — Reversible changes during rolling releases

3 December 2026 · S47-Q01–S47-Q12

Assume Java 21 without preview features, HotSpot, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, and Apache Kafka 4.0 where named. A rolling release replaces instances gradually, so old and new versions overlap. The service designs are illustrative, and the two coding exercises use pseudocode.

**1. An exporter uses absolute values to make signed deltas smaller. How can it preserve both signs in a compact encoding?**

**Say aloud:** “A variable-length integer uses fewer bytes for smaller unsigned values. Taking the absolute value loses the sign, and the smallest Java int has no positive int counterpart. ZigZag encoding solves both problems by interleaving signs. Zero maps to zero, minus one to one, one to two, and minus two to three. For a Java int I form the encoded bits by shifting left once and XORing with the sign mask from an arithmetic right shift by 31. I decode with a zero-fill right shift and a mask derived from the low bit. The encoded bits represent an unsigned value, so I widen them without sign extension before handing them to a long-based varint writer. I would test both boundary values and compare exact bytes to a reference implementation.”

**Example:** For `int x`, encode with `int bits = (x << 1) ^ (x >> 31)`. Decode with `(bits >>> 1) ^ -(bits & 1)`. `Integer.MIN_VALUE` maps to `0xffffffff`, which `Integer.toUnsignedLong(bits)` reads as 4,294,967,295.

**Deep dive / verification:** Both bit transformations have constant cost per fixed-width integer. A protobuf unsigned varint of that maximum 32-bit value occupies five bytes. Verify zero, both signs, both extremes and randomized round trips. Deploy a distinct field or format when existing readers interpret the old encoding differently.

**Follow-ups:** Why does arithmetic right shift belong in the encoder and zero-fill shift in the decoder? The former makes an all-zero or all-one sign mask. The latter moves unsigned magnitude bits down without replicating the word's top bit.

**Primary references:** [Java 21 Language Specification on shift operators](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.19), [Protocol Buffers signed-integer encoding](https://protobuf.dev/programming-guides/encoding/#signed-ints).

---

**2. Two operators queue rollbacks for a shared in-process routing table. How can a delayed rollback preserve a newer activation?**

**Say aloud:** “I make rollback conditional on the activation it was approved to reverse. An activation is one publication of an immutable routing table. I store each activation in a fresh wrapper, even when it restores an older table. When the operator's command runs, I compare and set the atomic reference from the exact observed activation to a fresh wrapper for the chosen historical table. If another operator has changed the active reference, I report a conflict so the decision can be revisited. I keep one snapshot per request so it uses a consistent table. That gives one Java process a single atomic publication point. A fleet-wide rollback needs an authoritative version check, and draining requests that started before publication requires separate coordination.”

**Example:** A rollback was approved for activation 17, but activation 18 wins before it runs. The attempt fails. If an authorized rollback later restores the table from 16, it creates activation 19, with a new wrapper.

**Deep dive / verification:** `AtomicReference.compareAndSet` compares object references with `==`. Avoid recycling wrappers, even when payloads are equal. Force the race with a latch so the losing operator holds its expected object until after the competing update. Retain the history needed to resolve rollback targets and bound its storage.

**Follow-ups:** Should the worker fetch the latest pointer and try again after a conflict? Only after a new decision. Automatic retries against a different activation would remove the precondition that protects the winner.

**Primary reference:** [Java 21 AtomicReference](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicReference.html).

---

**3. A Java service swaps its JDK image and cold starts slow down even though every pod starts. How do you test whether a class archive stopped helping?**

**Say aloud:** “Class Data Sharing lets HotSpot start from a prepared archive of class data. Application Class Data Sharing adds application classes to that idea. If an image supplies a custom archive from a different runtime or incompatible application layout, automatic sharing can let the JVM start while the expected archive is skipped. I would inspect JVM sharing and class-load logs from the actual image, looking for the application archive and representative classes loaded from it. Then I would compare matched fresh starts with and without sharing, measuring process startup and time until the application serves traffic. I would build and test archives with the intended runtime and application layout. I would use strict sharing in a validation job because requiring it at startup can turn incompatibility into an outage.”

**Example:** A new container layer updates HotSpot but retains yesterday's dynamic application archive. The service reaches readiness. Startup logs indicate rejection of the application archive, so rebuild it before attributing the change to Spring initialization.

**Deep dive / verification:** Check `-Xlog:cds=info,class+load=info` in a bounded startup probe run. Seeing a shared core class alone does not confirm the application archive. Compare several launches under equivalent resource limits. Include artifact size, archive maintenance and variability from external startup dependencies.

**Follow-ups:** Does an archive eliminate class initialization or JIT warm-up? It supplies archived class data. Measure application initialization and subsequent compilation separately.

**Primary references:** [Java 21 Class Data Sharing guide](https://docs.oracle.com/en/java/javase/21/vm/class-data-sharing.html), [Java 21 launcher and archive options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html#application-class-data-sharing).

---

**4. A Spring Boot timeout is renamed while different release versions share one deployment template. How do you preserve the configured timeout?**

**Say aloud:** “Configuration binding translates values from property sources into typed settings. Spring Boot's deprecated-property annotation can tell tools which key replaces an old one. The application still needs runtime binding for the old key. I would explicitly bind both names for the overlap, resolve them into one duration before applying a default, and define what happens if both are present. For this timeout I would reject unequal effective values so the fleet cannot silently split. I would keep the old key in the deployment template until rollback releases can interpret the new configuration, and have the transitional template emit equal durations when it contains both keys. I would exercise real property sources with both binaries, covering omission, explicit zero, malformed values and disagreement across sources.”

**Example:** A transitional template uses both `labels.timeout=750ms` and `labels.request-timeout=750ms`. Resolve each key using Boot's property-source order, then compare the two typed values. An environment override of just one effective key can trigger a conflict.

**Deep dive / verification:** Two names introduce two precedence decisions: how sources choose a value per key and how the application resolves competing keys. Keep removal of the earlier key separate from rollout of the renamed one. Validate the resolved duration before constructing clients, and document deployment-level treatment of conflicts.

**Follow-ups:** Does relaxed binding translate the old name to the new one? It accepts spelling variants of a property name. A semantic rename still needs a binding path or a deployment migration.

**Primary references:** [Spring Boot 3.5 deprecated-property annotation](https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/context/properties/DeprecatedConfigurationProperty.html), [Spring Boot 3.5 external configuration](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html).

---

**5. A new Hibernate service uses narrow SQL updates. What can an older full-row writer still overwrite?**

**Say aloud:** “Hibernate dirty checking detects changes to managed entities. DynamicUpdate can make an update include only the fields that changed. That helps when independent writers own different columns, but an older writer may still send a stale value for a column it never intended to change. I would treat column ownership and lost-update detection as cross-version contracts. A version check on the row detects competing writes only when the participating write paths test and advance the shared version. I would inventory both releases, batch jobs and direct SQL before relying on it. If I cannot upgrade the older writer first, I would defer overlapping edits or store independently owned fields in separate rows. In tests I would force both commit orders and check the final row.”

**Example:** On an unversioned row, the older service reads title “Blue” and owner “Kim”. The new service updates owner to “Lee”. The old service changes title and issues an update containing both title and the stale owner “Kim”.

**Deep dive / verification:** Check emitted SQL and conflict behavior with two independent transactions and a controlled interleaving. Vary the same-field and disjoint-field cases. Narrow SQL can increase the number of statement shapes. Whole-row optimistic versioning can reject some independent edits, and either form still needs a transaction-level design for invariants across rows.

**Follow-ups:** Is a version column sufficient when a legacy SQL job bypasses it? The job must participate in the version contract for conflicting modifications to become visible to other guarded writers.

**Primary references:** [Hibernate 6.6 DynamicUpdate](https://docs.hibernate.org/orm/6.6/javadocs/org/hibernate/annotations/DynamicUpdate.html), [Hibernate 6.6 optimistic version locking](https://docs.hibernate.org/orm/6.6/userguide/html_single/Hibernate_User_Guide.html#locking-optimistic-version).

---

**6. Two binaries write the original unit during a database migration. When can a generated column maintain the new unit for both?**

**Say aloud:** “A stored generated column is a value the database computes whenever the row is written. It works during a mixed release when the new representation is a deterministic expression of base fields and both versions still write those fields. In PostgreSQL 17 I would let the database calculate the derived column, keep old writes compatible, and switch new queries to read it. For example, a distance stored as integer metres can expose integer millimetres after casting to a wide enough type. A writer trying to assign the generated value directly would fail. I would plan for the table rewrite when adding it, test legacy statements against the new schema, and keep the original unit authoritative until the rollout can support finer-grained inputs.”

**Example:** A nullable `distance_m integer` feeds `distance_mm bigint GENERATED ALWAYS AS (distance_m::bigint * 1000) STORED`. An update supplying `distance_m = 3` automatically produces 3,000 millimetres.

**Deep dive / verification:** PostgreSQL 17 restricts generated expressions to immutable functions and eligible row-local inputs. Verify null handling, numeric bounds, actual legacy SQL, lock time and disk headroom on representative data. A stored projection adds storage and write work. If the old value cannot represent new inputs such as 3,250 millimetres, making the projection independently writable requires a different migration.

**Follow-ups:** When would a view suffice? When consumers need only a computed read interface and a runtime expression meets query performance requirements. A stored column can expose a materialized value to indexes while adding write cost.

**Primary references:** [PostgreSQL 17 generated columns](https://www.postgresql.org/docs/17/ddl-generated-columns.html), [PostgreSQL 17 ALTER TABLE](https://www.postgresql.org/docs/17/sql-altertable.html).

---

**7. A Kafka rollout pins a topic setting temporarily. How do you restore inheritance without confusing it with the previous effective value?**

**Say aloud:** “A topic override supplies a value explicitly. When the override is absent, Kafka gets the effective value from the applicable broker default. Before changing a topic, I record both the value and where it came from. If the original intent was to inherit, I use an incremental DELETE to remove the override. Setting the old effective value would pin it and ignore later default changes. I check each resource result and describe the topic afterward because Kafka applies incremental updates atomically for one resource, while a batch can partly succeed. If the setting controls retention, I separately check the recovery requirements. Restoring a configuration can change future behavior, while segments already removed require a separate recovery source.”

**Example:** A topic inherits seven days, is temporarily pinned to three days, and the default moves to ten days. Removing the topic override restores inheritance at ten days. Setting seven days restores a number and leaves the topic pinned.

**Deep dive / verification:** Record `ConfigEntry.source()` alongside the intended state, and distinguish an explicit topic override from a default. Reconcile from freshly described state after timeouts. With multiple configuration owners, coordinate writes so a delayed restoration does not erase somebody else's explicit change. Test on a disposable topic before touching retention on important data.

**Follow-ups:** If the business agreement promised exactly seven days, do you remove the override? Restore according to the agreed policy. A fixed seven-day requirement and inheritance are distinct desired states.

**Primary references:** [Kafka 4.0 Admin incremental configuration updates](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/admin/Admin.html#incrementalAlterConfigs(java.util.Map,org.apache.kafka.clients.admin.AlterConfigsOptions)), [Kafka 4.0 configuration operations](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/admin/AlterConfigOp.OpType.html), [Kafka 4.0 broker topic defaults](https://kafka.apache.org/40/configuration/broker-configs/).

---

**8. A shared HTTP cache serves the new response format to an old client. How can both formats safely share one URL?**

**Say aloud:** “Content negotiation lets an HTTP client express which response formats it accepts. In this case I would select the representation from the Accept header, keep the existing default for clients that send no preference, and report the selected type with Content-Type. I would return Vary: Accept on all cacheable variants, including the default. This tells a shared cache to reuse a stored response only when the selecting request fields match under HTTP's cache rules. I would verify the actual CDN configuration and both cache-fill orders, and deal with entries cached before Vary was introduced. Strong validators must remain appropriate to the selected representation. If we cannot rely on the intermediaries, a distinct versioned URL can make the cache separation explicit.”

**Example:** A public station timetable returns legacy JSON by default and a new structure to clients requesting `application/vnd.timetable.v2+json`. Warm the cache with v2, then send a request with no Accept header and check its body and Content-Type.

**Deep dive / verification:** Verify warm hits and conditional revalidation in both directions, including mismatched validators. Check that the CDN honors the relevant header and handles the variety of Accept values within the allowed cache footprint. Purge or age out preexisting entries using the rollout's cache policy.

**Follow-ups:** Why include Vary on the default? A default entry without it can be reused for a later request that explicitly selects the new variant.

**Primary references:** [RFC 9110 on Vary](https://www.rfc-editor.org/rfc/rfc9110.html#name-vary), [RFC 9111 on cache matching](https://www.rfc-editor.org/rfc/rfc9111.html#name-calculating-cache-keys-with).

---

**9. Old and new workers encrypt records during a release. What must stay unique if they share an AES-GCM key?**

**Say aloud:** “AES-GCM encrypts data and produces an authentication tag so changes can be detected. Its nonce is a per-encryption input that must be unique under the same key. If every worker starts a local counter at zero after deployment, workers sharing a key can reuse a nonce even when each counter is correct locally. I would use a vetted scheme that enforces the per-key limit across both versions, for example assigning disjoint durable counter ranges without ever reissuing them. I would include the key identifier with stored data and keep approved decryption keys available while any retained record still needs them. I would test restarts, retries and partial rollback, and check that decryption authenticates the record before releasing it to callers.”

**Example:** In a design with durable nonce-range allocation, workers A and B obtain disjoint ranges for key K. A crashes halfway through its range. Its unused suffix is discarded and a restarted worker receives a different range for K.

**Deep dive / verification:** Make the allocator's durability and restore behavior explicit. Restoring old allocator state can reissue ranges. Fence encryption after an uncertain restore and use a fresh key before resuming if uniqueness cannot be established. Authenticate application metadata that must be bound to ciphertext using associated data, meaning metadata checked by the tag even though it remains visible. Supply it before ciphertext processing in Java's GCM API.

**Follow-ups:** Does re-encrypting the same plaintext on retry let you reuse the nonce? Treat it as a new encryption and allocate a fresh nonce. Retransmission can instead reuse the exact stored ciphertext and metadata.

**Primary references:** [Java 21 Cipher GCM contract](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/javax/crypto/Cipher.html), [NIST SP 800-38D on GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final).

---

**10. New clients can write a precision the rollback release cannot represent. What release boundary should control that ability?**

**Say aloud:** “I separate deploying code that can handle finer values from accepting the first such value. During the rollback window I keep both write paths within the old representation's exact domain. For example, if the old app stores whole minutes, every accepted duration must still be a multiple of sixty seconds. I would enforce that at a shared write boundary so background jobs and newer replicas follow the same rule. Before lifting it, I would rehearse rollback with actual old binaries, verify those binaries and writers can no longer return after activation, and agree on forward repair for data outside their range. From the first incompatible committed value, routing traffic back to the old release can silently round data or fail, even if the schema change itself still rolls back cleanly.”

**Example:** Both releases can handle 120 seconds as two minutes. A request for 125 seconds is rejected with a clear validation result during overlap. After the precision gate is opened, 125 becomes a legitimate value and the recovery plan must preserve it.

**Deep dive / verification:** Identify which APIs, queued work, batch tools and import paths can write the value. Test allowed values and both sides of each legacy boundary, including null and overflow if supported. A request feature flag alone cannot protect a second write path. Measure incompatible commits before using an operational rollback decision, and ensure old workers cannot race with activation.

**Follow-ups:** Does keeping a rounded legacy column make rollback safe? Only if old readers and writers can use it without changing an accepted business value or making an incorrect decision. A lossy projection may still be suitable for an explicitly approximate display.

**Design basis:** The compatibility condition follows from the example's stated units and the legacy binary's whole-minute domain.

---

**11. A batch rewrites a dense identifier space. How do you build and validate the inverse in one pass?**

**Say aloud:** “I assume the forward array contains a proposed destination for each old ID from zero through n minus one. A reversible relabeling needs a bijection, meaning each destination has exactly one source and every destination is covered. I create an inverse array filled with a sentinel outside the valid ID range. For each source I check its destination's bounds, then check that the inverse slot is still unused before storing the source there. With n valid writes into n distinct slots, every slot must be filled. I would return the inverse only after the scan succeeds. This needs linear time and linear output space. I'd verify both compositions against the identity mapping, and test duplicates and out-of-range entries as failure cases.”

**Example:** Forward `[2, 0, 1]` becomes inverse `[1, 2, 0]`. Forward `[2, 0, 2]` is rejected when destination 2 appears again. The empty mapping is valid.

```text
inverse = n slots filled with -1
for oldId in 0 to n - 1:
  newId = forward[oldId]
  if newId < 0 or newId >= n:
    reject
  if inverse[newId] != -1:
    reject
  inverse[newId] = oldId
return inverse
```

**Deep dive / verification:** Inputs must be fixed for the scan, for example by caller ownership. The result consumes O(n) space, with O(1) working space beyond it. Reject malformed mappings before making externally visible edits. Use a map when the IDs are sparse and check against the actual target catalog if coverage matters.

**Follow-ups:** How would you invert a mapping between different-sized catalogs? A full inverse requires equal sizes and one-to-one coverage. An injective mapping into a larger catalog can instead expose a partial inverse with explicitly missing entries.

---

**12. Two ordered migration scripts share temporary space. How many interleavings stay within budget throughout?**

**Say aloud:** “An interleaving is a combined order that preserves the order within each script. Assume every action changes used space by a fixed signed amount, actions are atomic, and there are no dependencies besides the two orderings and the budget. After taking i actions from the first script and j from the second, space equals the starting usage plus the two prefix sums. That value depends only on i and j. I fill a table of counts for those prefix pairs. Each valid pair receives counts from the two possible previous pairs, and an invalid pair receives zero. The final cell counts safe schedules. The table takes quadratic work for equally sized scripts, and a single rolling row is enough when I need only the count.”

**Example:** Start at 0 MiB with a capacity of 2 MiB. Script A changes usage by `[+2, -2]` and B by `[+1, -1]`. Exactly two schedules are safe: AABB and BBAA.

```text
for i in 0 to length(A):
  base = start + prefixA[i]
  for j in 0 to length(B):
    used = base + prefixB[j]
    if used < 0 or used > limit:
      ways[i][j] = 0
    else if i == 0 and j == 0:
      ways[i][j] = 1
    else:
      north = northOrZero(i, j)
      west = westOrZero(i, j)
      ways[i][j] = north + west
return ways[length(A)][length(B)]
```

**Deep dive / verification:** North means one fewer action from A, and west means one fewer from B. Out-of-grid counts are zero. The recurrence performs O((m+1)(n+1)) integer additions or checks, with O(min(m,n)+1) count slots using a rolling row. Space-delta prefix arrays use O(m+n+1) slots. Account for arithmetic growth with exact integers or specify a modulus if the caller wants modular counts. Verify small inputs by enumerating all merges, including an empty script and final usage in range after an unsafe intermediate step.

**Follow-ups:** What if a single action briefly peaks above its final space usage? Check the edge from the predecessor using that action's declared temporary peak. If resource usage depends on earlier interleaving history, extend the state to describe what affects future feasibility.

---

**Topic coverage:** Reversible signed encoding, guarded Java publication, JVM startup archives, Spring Boot property renames, Hibernate write ownership, PostgreSQL generated columns, Kafka override provenance, HTTP variant caching, authenticated storage, precision gates, and two coding exercises.

**Next set builds on:** Evidence for retiring compatibility paths, detecting clients that still use older contracts, and deciding when stored historical artifacts can be safely removed.
