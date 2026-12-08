# Set 46 — Reading durable data across versions

2 December 2026 · S46-Q01–S46-Q12

Assume Java 21 without preview features, Spring Framework 6.2 in a Spring Boot 3.5 service, Jakarta Persistence 3.2, PostgreSQL 17, Avro 1.12.0 on Kafka, and proto3 binary encoding where named. System examples are illustrative. The final two exercises use pseudocode.

**1. A stored Java record gains a required component. Why can old bytes reach the constructor and still fail to load?**

**Say aloud:** “A record component is a named part of a Java record, and its canonical constructor takes all those components. Java's native object deserialization reconstructs a record by matching stream fields by name and supplying the type's default for missing components. A missing reference arrives as null, and a missing int arrives as zero. If the canonical constructor requires a value that older writers never stored, it can reject those bytes. The stream compatibility identifier, serialVersionUID, does not have to match for records. Declaring the same identifier adds no protection against this failure. I would test artifacts emitted by the old release and apply an explicit migration rule where the historical meaning is known. If history lacks the necessary information, I would keep a legacy reader or reject those records with a clear reason.”

**Example:** An old Route record holds a destination. The new Route adds a required transport mode. Reading the old stream passes null for the mode. Filling it with ROAD is valid only if every historical route was a road route.

**Deep dive / verification:** Use the same fully qualified record name in separately compiled writer and reader processes. Verify application values in both directions if rollback is supported. For new long-lived data, a separately versioned representation lets migration policy evolve independently of the domain constructor. Use trusted fixtures for native deserialization.

**Follow-ups:** Can the constructor distinguish a missing primitive component from an explicit zero? Both produce the same argument. Preserve presence information in the stored representation if the distinction matters.

**Primary reference:** [Java 21 Object Serialization Specification](https://docs.oracle.com/en/java/javase/21/docs/specs/serialization/serial-arch.html#serialization-of-records).

---

**2. An importer uses replacement characters and collapses two distinct stored identifiers. How should it decode them?**

**Say aloud:** “I treat decoding as part of identity validation. Malformed UTF-8 is a byte sequence the encoding cannot interpret. If the decoder replaces invalid input, different byte sequences can become the same string and then the same map or database key. For an identifier that requires UTF-8, I would configure a CharsetDecoder to report errors, reject or quarantine the row before creating its key, and keep only safe diagnostic metadata. I would separately define valid characters and any Unicode normalization, which maps equivalent text to a consistent form. Tests should include valid non-ASCII identities, malformed bytes and a character split across chunks. In a streaming decoder I preserve unconsumed bytes and signal final input only at the actual end of the field or stream.”

**Example:** UTF-8 bytes 0x80 and 0x81 are invalid as standalone bytes. A replacement decoder may produce U+FFFD for both. Strict decoding rejects each before lookup.

**Deep dive / verification:** Work is linear in the input length. Bound length before allocating output, and keep the stateful decoder thread-confined or explicitly synchronized. In an incremental decode, underflow can mean that more bytes are needed. Flush after a successful final decode and distinguish malformed input from output-buffer exhaustion.

**Follow-ups:** Should a literal U+FFFD always be rejected? Its encoding is valid. Whether the character is allowed belongs to the identifier policy.

**Primary reference:** [Java 21 CharsetDecoder](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/charset/CharsetDecoder.html).

---

**3. Two schema catalogs both contain ID 19. How can one Java process share decoder plans safely?**

**Say aloud:** “A schema ID identifies a data layout within a catalog. If two catalogs allocate IDs independently, the number is meaningful only within its catalog. I would key the cache by trusted catalog and schema ID, plus the reader version if the cached decoding plan depends on it. I would share immutable plans and give each call its own mutable decoding state. When deploying a new reader, I would build entries under the new version and let old ones expire or explicitly retire them. I would bound the cache and handle a confirmed missing schema separately from a temporary outage. Finally, I would test concurrent requests for the same numeric ID in both catalogs and replay each catalog's bytes with the intended reader version.”

**Example:** The freight catalog's ID 19 describes a distance. The warehouse catalog's ID 19 describes a bin code. A cache keyed by the number alone can return the wrong plan even when the cache is thread-safe.

**Deep dive / verification:** Pin the catalog from trusted connection or stream configuration. If a catalog can reassign IDs, incorporate an authoritative generation or content identity. Concurrent misses can amplify catalog traffic. Coalescing one bounded in-flight lookup per composite key can help, provided an exceptional completion does not permanently prevent retries.

**Follow-ups:** Cache a timeout as “unknown schema”? A timeout supplies no evidence of absence. A short lifetime for a confirmed missing entry can help when IDs can appear later.

**Primary reference:** [Confluent Schema Registry contexts and ID scope](https://docs.confluent.io/platform/current/schema-registry/schema-contexts-cp.html).

---

**4. Old and new Spring Boot pods expect different serialized values in a shared remote cache. How do you roll out safely?**

**Say aloud:** “A cache namespace is part of the address used to find a stored value. I would give incompatible value formats different namespaces and verify that the provider maps them to physically separate keys. Spring's Cacheable lets me select a cache name and key, while the provider controls storage. I would retain the old namespace during the rollback window and have data changes invalidate both namespaces if either can still serve requests. The cost is extra memory and more misses while the new cache warms, so I would measure load on the source of truth. I would run both releases against the same backend and verify reads, writes, invalidation and a rollback with entries from both formats present.”

**Example:** Version one caches an arrival timestamp in arrivals-v1. Version two caches a structured arrival window in arrivals-v2. Both use the same authorized shipment identity and derive values from the source of truth.

**Deep dive / verification:** Confirm that the backend applies cache-name prefixes or another form of key separation. Verify that the rollback binary can still read authoritative data. Invalidation requests leave windows during outages or concurrent fills, so define the acceptable staleness and retain established freshness controls.

**Follow-ups:** Can a version tag in the value replace a namespace? It can help if both serializers can reach the tag and turn incompatibility into a bounded miss. An old decoder that fails first still needs address separation.

**Primary reference:** [Spring Framework 6.2 Cacheable](https://docs.spring.io/spring-framework/docs/6.2.0/javadoc-api/org/springframework/cache/annotation/Cacheable.html).

---

**5. A JPA converter reads both old and new values. Why does a JPQL equality query miss some rows?**

**Say aloud:** “An AttributeConverter translates a Java attribute to its database representation and back. A converter that accepts both stored forms can make loading by primary key work. In JPQL, the query language for Jakarta Persistence entities, the provider also converts the literal or parameter being compared with that attribute. If the converted parameter has only the new form and the database compares literal strings, old rows remain invisible to the query. I would verify lookup, uniqueness and index use before switching writes. For a mixed dataset, I could add a canonical indexed column that every writer maintains, then backfill and verify it before cutover. That adds migration work and storage, but gives database comparisons a stable value while both application versions can still read their data.”

**Example:** A warehouse code has forms `blue:17` and `v2|blue|17`. Hydration accepts both. A parameter converted to the latter misses old rows under exact text equality.

**Deep dive / verification:** Store both forms, flush to send pending changes to the database, then clear the managed entities so subsequent loads read the stored rows. Test both ID lookup and equality. The shadow column requires participation from every relevant writer or database-owned maintenance. Check collisions before adding canonical uniqueness.

**Follow-ups:** Will a JPQL function make converter behavior portable? The spec leaves functions on converted attributes undefined. Use an explicitly mapped comparison value or a database-specific query with integration coverage.

**Primary reference:** [Jakarta Persistence 3.2, type conversion of basic attributes](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2#type-conversion-of-basic-attributes).

---

**6. A view shields old readers while a table changes. What does PostgreSQL enforce when replacing it?**

**Say aloud:** “A view exposes a named query as a table-shaped interface. PostgreSQL permits replacing its definition when existing output columns keep their names, order and types. It allows new columns at the end. Those checks preserve part of the shape, while the calculation behind a column can change. I would preserve the old view's units, null behavior and row meaning, and introduce a second view for a breaking change. I would test actual old clients on a database with both historical and new rows. I would also compare query plans, since translating values inside the view can affect performance. I would retire the old interface when the remaining clients have migrated and the rollback window has ended.”

**Example:** The bigint duration_seconds column keeps its legacy units and rounding rule even after the storage table starts recording milliseconds. The second view exposes native milliseconds.

**Deep dive / verification:** Compare nulls, rounding boundaries and cases where absence carries meaning. Appending a column may still break clients that expect a fixed column count from SELECT *. For an updatable view, verify write routing and permissions separately.

**Follow-ups:** Does successful replacement prove that a new join returns one row per shipment? Column checks permit row multiplication. Assert cardinality using one-to-many fixtures.

**Primary reference:** [PostgreSQL 17 CREATE VIEW](https://www.postgresql.org/docs/17/sql-createview.html).

---

**7. Kafka replay assigns a new value to yesterday's Avro records without changing the bytes. Where did that value come from?**

**Say aloud:** “In Avro, the writer schema describes how the bytes were encoded, and the reader schema describes what the application expects. If the writer schema lacks a field that the reader declares with a default, Avro supplies that reader default. The same Kafka record can therefore yield a different value after a reader schema change. I would preserve access to writer schemas for the full replay window and record the reader version used for an auditable calculation. I would give missing historical information an explicit meaning, such as UNKNOWN. Then I would replay the same captured bytes through both reader schemas and compare business outputs, including records where the writer actually supplied the field.”

**Example:** Historical package events omit handlingClass. Reader A supplies STANDARD, and reader B supplies UNKNOWN. A pricing projection may change if it had treated the default as evidence of eligibility for a standard rate.

**Deep dive / verification:** A field default is used during reader resolution when that field is absent from the writer schema. Avro still encodes the field when the writer schema contains it. Reproducing a business result also requires the historical rule or an explicit decision to recompute under current rules.

**Follow-ups:** Can the latest reader schema replace a missing writer schema? Binary data must be parsed according to the actual writer layout. Recover it through the format's trustworthy schema identity mechanism.

**Primary reference:** [Avro 1.12.0 schema resolution](https://avro.apache.org/docs/1.12.0/specification/#schema-resolution).

---

**8. An old relay parses and forwards a new proto3 message. Why does a JSON hop lose the new field?**

**Say aloud:** “An unknown field is a field number in the binary message that has no definition in the relay's local schema. Proto3 binary parsing preserves unknown fields, and binary serialization can pass them onward. Converting the parsed message into JSON loses unknown fields. Rebuilding a message by copying only known fields does the same. If the relay just needs to forward messages, I prefer forwarding the original bytes. If it must modify known fields, I use message-oriented APIs and verify the remaining fields with the deployed runtime. For a required public JSON boundary, I would version the boundary and define what survives it. I would send the newest message through the oldest relay and check it using the newest receiver.”

**Example:** A sender adds a handling note at field 28. An old binary relay can preserve it even though it cannot interpret it. Converting through JSON with the old schema drops it.

**Deep dive / verification:** Test every proxy and serializer, including any retry or dead-letter redrive that re-encodes messages. Binary decode and re-encode need not preserve byte order. If integrity covers the original bytes, forward them unchanged or use a separately defined and validated transformation.

**Follow-ups:** Can the relay enforce a new rule based on an unknown field? It has no declared interpretation for that field. Use enforcement at a component that understands it and make that constraint explicit in routing.

**Primary reference:** [Proto3 unknown fields](https://protobuf.dev/programming-guides/proto3/#unknowns).

---

**9. A signed export carries a format version alongside its bytes. Which parts must the verifier authenticate?**

**Say aloud:** “A valid signature under a trusted key gives integrity and origin evidence for the signed input. I would bind the export's format version, purpose and scope to the bytes in the signed payload or a protected JWS header. JWS means JSON Web Signature. Its JSON serialization can also include an unprotected header, whose values have no signature integrity. I would allow only configured algorithms and keys, verify the signed input, then authorize its scope and select a supported decoder. I would reject inconsistent metadata and test changes to the format version and attempts to import an export under the wrong tenant. To prevent repeat imports, I would track an authenticated import identity and commit that check with the import outcome. A freshness limit can narrow the acceptance window.”

**Example:** An artifact is signed for inventory format 2 and warehouse A. A transport routing label supplies a preliminary hint, and the importer checks it against authenticated metadata before dispatching the payload.

**Deep dive / verification:** Initially parse only the bounded envelope needed for verification. Scope the trust configuration to the intended issuer and use case. A valid signature can cover an obsolete format or an artifact already imported. Apply decoder resource limits and record safe rejection reasons.

**Follow-ups:** Does HTTPS remove the need to authenticate stored metadata? HTTPS protects a connection to a peer. A later import needs independently verifiable artifact metadata when the export can cross storage or forwarding boundaries.

**Primary reference:** [RFC 7515, JWS JSON Serialization](https://www.rfc-editor.org/rfc/rfc7515.html#section-7.2).

---

**10. New producers write durable version-2 jobs. What must remain running if the old worker only understands version 1?**

**Say aloud:** “A durable job can outlive its producer. Before enabling version-2 writes I would route them through a queue or claim rule that requires version-2 capability. In the rollback plan I would name who can finish jobs after producers switch back. If conversion to version 1 loses a requirement, I would keep a compatible worker or pause that queue with a defined recovery deadline. I would deploy compatible readers first and exercise rollback with queued and leased jobs. A lease is a time-limited claim. Restoring the old producer is safe only if accepted jobs still have a viable route to completion. I would also verify that job identity survives retries and worker replacement so duplicate delivery can be handled safely.”

**Example:** A version-2 export requests redaction by category. Version 1 cannot represent that rule. Old workers claim version-1 jobs, while a compatible pool continues processing version-2 jobs.

**Deep dive / verification:** Estimate drain time from backlog and compatible throughput. Count in-flight claims, delayed retries and producers still finishing requests. Treat that as an estimate. A finite upper bound also needs limits on retries and processing time, and a minimum available completion rate. Exercise duplicate completion during worker replacement and retain the durable job identity.

**Follow-ups:** Can producers write when the compatible pool has zero capacity? Admit work only within the promised completion window. Where that window cannot be met, reject or defer under an explicit client contract.

---

**11. Which conversion route minimizes peak temporary storage when upgrading an archived format?**

**Say aloud:** “I model formats as vertices and one-way converters as edges. Assume each edge cost is nonnegative temporary space, stages run sequentially, and scratch from one stage is reclaimed before the next. A route then costs the largest edge on it. I adapt Dijkstra's algorithm, which processes the lowest known route cost first. Extending a route takes the maximum of its previous cost and the new edge. A priority queue selects the cheapest pending route, and a predecessor records the chosen converter. Since adding steps cannot lower the peak, the first current target removed from that queue is optimal. I would test cycles, disconnected formats, parallel edges and a route with lower peak but higher total scratch use.”

**Example:** Direct A to D needs 8 GB. A to B needs 5 GB and B to D needs 6 GB. The two-stage route peaks at 6 GB under the reclamation assumption.

~~~text
best[source] = 0; other vertices have no entry
push (0, source)
while the heap is nonempty:
    peak, u = pop the smallest peak
    if peak differs from best[u]: continue
    if u is target: return peak and reconstruct the route
    for each converter u -> v with scratch cost w:
        candidate = max(peak, w)
        if v has no entry or candidate < best[v]:
            set best[v] and record its incoming edge
            push (candidate, v)
return unreachable
~~~

**Deep dive / verification:** With adjacency lists and a heap that inserts a new entry on improvement, time is O(V + E log(E + 2)) and space is O(V + E), including the graph. Source equal to target needs zero scratch. Compare against exhaustive simple paths on small graphs. If stages retain scratch or lose capabilities needed later, the format vertex alone may fail to identify the full state.

**Follow-ups:** How can I check whether 6 GB is enough without finding the optimum? Traverse using only edges costing at most 6 GB. This also gives an independent test oracle.

---

**12. An old format concatenated variable-length tags without separators. How do you detect ambiguous decoding?**

**Say aloud:** “I count possible segmentations only up to two, because the outcomes we care about are none, one or multiple. A segmentation splits the bytes into consecutive dictionary tags that cover the whole input. I put the tags in a trie, a tree whose paths share prefixes. Then I keep an array where entry i counts ways to decode the first i bytes, capped at two. There is one way to decode the empty prefix. At each reachable position I walk the trie over the remaining input and add its count to the end of every matching tag. I would test overlapping tags and impossible suffixes, and flag ambiguous input for review so a guessed interpretation never becomes canonical data.”

**Example:** Tags A, AB, and B give two valid interpretations for input AB. Use the single tag AB or the sequence A followed by B.

~~~text
ways[0] = 1; all later entries start at 0
for start in 0 .. n - 1:
    if ways[start] == 0: continue
    node = trie root
    for end in start .. n - 1:
        node = child of node for the byte at end
        if node is missing: break
        if node ends a tag:
            ways[end + 1] = min(2, ways[end + 1] + ways[start])
return ways[n]  // 0 = impossible, 1 = unique, 2 = ambiguous
~~~

**Deep dive / verification:** With bounded-time edge lookup, dictionary length sum D, longest tag length L and input length n, time is O(D + n × min(n, L)) for a nonempty dictionary and auxiliary space is O(D + n). Reject empty tags, which permit arbitrarily many insertions. Deduplicate spellings if a spelling has one meaning. If identical bytes represent distinct tags, model those alternatives explicitly. Empty input has one empty segmentation unless the enclosing protocol disallows it.

**Follow-ups:** How do you return the unique sequence? Save a predecessor when a position first becomes reachable. If the final count is one, following predecessors recovers the only valid segmentation.

---

**Topic coverage:** Java record reconstruction, strict character decoding, concurrent decoder caches, Spring cache format changes, JPA equality, PostgreSQL view interfaces, Avro replay, Protobuf forwarding, signed artifact metadata, durable job rollback, graph search and dynamic programming.

**Next set builds on:** Reversible transformations, evidence that mixed-version writers preserve shared invariants, and compatibility checks for rolling releases.
