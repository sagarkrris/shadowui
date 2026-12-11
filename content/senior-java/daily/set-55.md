**Set 55 · 11 December 2026 · S55-Q01–S55-Q12**

Assume Java 21 without preview features, Spring Boot 3.5, Hibernate ORM 6.6, PostgreSQL 17, Kafka 4.0, and ordinary private Amazon S3 buckets where specified. The examples are illustrative. Start with the Java contracts, then trace what happens when a delete crosses several systems or a backup is restored.

**1. Why would an in-memory deletion walk track objects by reference identity?**

**Say aloud:** “Reference identity means two variables refer to the same object instance. A cleanup walk over a Java object graph may need to clear every distinct buffer owner it visits, even when two owners compare equal by document ID. If I use an ordinary HashSet with that equality rule, I can skip a second owner and leave its buffer attached. I would keep a method-local visited set backed by IdentityHashMap and mark each instance when I first discover it. That also terminates traversal when references form a cycle. I would use business IDs separately for durable deletion requests. Object references are meaningful only within the running process, and the traversal needs a stable graph or explicit ownership if other threads can modify the links.”

**Example:** Two equal export views for document 42 each own a separate byte buffer. Both point at the same metadata object. An identity walk processes both views and processes their shared metadata once.

**Deep dive / verification:** In Java 21 use `Collections.newSetFromMap(new IdentityHashMap<>())`. Test equal-but-distinct instances, a shared child and a cycle. With a stable graph and expected constant-time hashing, time is O(V + E) and working memory is O(V) for V instances and E links. Clearing Java references also leaves any separately retained copies under their own owners.

**Follow-ups:** Can an identity visited set coordinate multiple cleanup processes? No shared object identity spans processes. Use a stable tenant-scoped resource identifier and explicit completion records there.

**Primary reference** [Java 21 IdentityHashMap](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/IdentityHashMap.html).

---

**2. Does an opaque VarHandle flag publish a deletion manifest to another thread?**

**Say aloud:** “A VarHandle gives Java code access to a variable with a chosen memory-ordering mode. An opaque read or write is atomic and coherent for the flag itself, but that alone gives the reader no publication guarantee for a separate manifest field. In a one-shot handoff, the writer can finish filling the manifest before setting the flag with release semantics. The reader then uses acquire semantics on that same flag and reads the manifest only after observing the published value. I would normally publish an immutable manifest through a volatile reference because it expresses the whole handoff directly. In either design I would keep the published contents immutable and define a separate versioned protocol if multiple manifests can be published.”

**Example:** A loader builds a list of 40 deletion IDs before publishing `ready = true`. A reader that sees a matching release write through an acquire read may use the completed list. Opaque access to the flag alone leaves the list unprotected.

**Deep dive / verification:** Review every reader and writer access mode. Access modes chosen through a VarHandle override declaration-site ordering for that access. Use a concurrency litmus test to exercise the forbidden outcome and derive correctness from the Java contract even when a weaker version passes locally.

**Follow-ups:** Can I toggle the same flag for each batch? A reader can miss transitions or pair a flag with the wrong payload. Publish a single immutable object holding both the generation and the manifest, or model per-batch delivery with a queue.

**Primary reference** [Java 21 VarHandle access modes](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/invoke/VarHandle.html).

---

**3. Why can an expired archive stay mapped after its Java file channel closes?**

**Say aloud:** “A memory mapping gives Java code a buffer that accesses a region backed by a file. When FileChannel.map returns a MappedByteBuffer, closing the channel closes that handle while the mapping has its own lifetime. A buffer kept by a reader can still access the mapped region, and filesystem behavior around deleting a mapped file depends on the platform. I would first stop issuing new readers, drain the existing ones, and account for every component that owns a buffer or derived view. If I need a deterministic no-preview lifetime in Java 21, I would consider bounded reads through a channel that I explicitly own and close. Then I would measure the throughput cost and rehearse expiry on the actual filesystem.”

**Example:** The cleanup worker closes its channel, but an archive reader still has a mapped view. A successful path deletion on one filesystem cannot establish that an existing reader lost access.

**Deep dive / verification:** The Java 21 buffer mapping API ties the mapping to garbage collection, which gives no application-controlled release deadline. Reproduce live reader, drained reader, and restart cases on every supported storage platform. Distinguish a pathname disappearing, the mapping releasing resources, and all replicas purging the underlying data.

**Follow-ups:** Can I truncate the file while the readers are active? The mapping may become inaccessible and a later access can fail. Stop admissions and drain readers before changing the backing file.

**Primary references** [Java 21 MappedByteBuffer](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/MappedByteBuffer.html) and [Java 21 FileChannel mapping contract](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/FileChannel.html).

---

**4. Why is a Spring Boot erasure worker missing when its indexed sink list is configured?**

**Say aloud:** “Spring Boot evaluates a property condition against names in its Environment when deciding whether to register a bean. A collection can be represented as indexed keys such as sinks zero and sinks one. Finding those keys does not establish that the unindexed property name exists, so ConditionalOnProperty on that name can skip the worker even though the list would bind. I would make worker activation an explicit boolean setting and bind the sink list into typed configuration. When activation is true, startup validation should require every mandatory destination. That gives operators a clear failure when they enable a worker with incomplete settings. If list membership really controls registration, I would use a custom binding-aware condition and test every supported configuration source.”

**Example:** Given only `erasure.sinks[0]=search`, a condition on `erasure.sinks` can fail. With an explicit `erasure.enabled=true`, validate that the bound list contains both required destinations, such as search and export storage.

**Deep dive / verification:** Exercise the real profile and indexed environment-variable form in a context startup test. Assert disabled, enabled and complete, and enabled but missing a mandatory sink. Report a startup error for incomplete mandatory propagation so silence cannot look like success.

**Follow-ups:** Can I replace the check with `erasure.sinks[0]`? That only checks one representation and one slot. Binding and validating the effective list tests the actual destination contract.

**Primary references** [Spring Boot 3.5 ConditionalOnProperty](https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/autoconfigure/condition/ConditionalOnProperty.html) and [Spring Boot 3.5 external configuration](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html).

---

**5. Why can't a Hibernate purge job turn off an entity's SQLRestriction?**

**Say aloud:** “A soft delete leaves a row in the database and changes its lifecycle state. Hibernate's SQLRestriction adds a fixed SQL predicate to generated statements for the mapped entity or collection. That makes an active-only view straightforward, but the restriction is always applied and cannot be parameterized or switched off for a purge worker. I would keep the active mapping and give the purge job a narrow repository operation over the underlying rows. It should receive a tenant and an explicit expiry cutoff, evaluate eligibility again at mutation time, and return a count for reconciliation. The job needs its own authorization and tests, because a read restriction in an ORM mapping cannot protect every path that can query the table.”

**Example:** A mapping with `@SQLRestriction("deleted_at IS NULL")` omits a row soft-deleted on December 1. A dedicated parameterized purge can target deleted rows before the cutoff for one tenant and still respect any durable hold.

**Deep dive / verification:** Check generated SQL and committed rows from a fresh context. Test an active row, an expired row on hold, equal cutoff time, and a deleted row from another tenant. If using native DML, design around managed objects and affected caches explicitly, since the mutation is outside normal per-entity removal.

**Follow-ups:** When would a Hibernate filter make sense? When a read policy really needs session-level parameters or enablement. The job still needs its own scoped operation and an authorization boundary.

**Primary reference** [Hibernate ORM 6.6 SQLRestriction](https://docs.hibernate.org/orm/6.6/javadocs/org/hibernate/annotations/SQLRestriction.html).

---

**6. When can a PostgreSQL purge remove a parent before its final reference?**

**Say aloud:** “A foreign key guarantees that a reference points to a valid row when the constraint is checked. PostgreSQL can defer a deferrable foreign key with NO ACTION until transaction end, so one transaction can temporarily delete a parent while replacing or removing its last reference. RESTRICT checks that delete without allowing the action to be deferred. If I control the order, I would normally update the references first because that keeps the invariant true at each statement. Deferral can help when a legitimately atomic operation has an awkward ordering, but I would name the exact constraint and check it before reporting success. A rollback should leave both the parent and its original references available.”

**Example:** An audit pointer can be redirected from expired manifest 7 to approved manifest 9 in the same transaction that deletes 7. With deferred `NO ACTION`, the operations can occur parent first. If any pointer still references 7, the deferred check fails.

**Deep dive / verification:** Exercise both actions, add a second surviving reference, and test rollback after the first delete. An index on the referencing column can make finding references cheaper. Check that manifest 9 belongs to the same tenant by schema or an equivalent enforced invariant.

**Follow-ups:** Can I apply the same plan with two separate jobs? The first transaction must satisfy its own check. Coordinate both mutations in one transaction or move the references before scheduling deletion.

**Primary references** [PostgreSQL 17 foreign keys](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK) and [SET CONSTRAINTS](https://www.postgresql.org/docs/17/sql-set-constraints.html).

---

**7. Can Kafka DeleteRecords remove just one customer's event from a shared partition?**

**Say aloud:** “A Kafka partition is an ordered log, and an offset identifies a position in that partition. DeleteRecords advances a partition's lower readable boundary by deleting an offset prefix. A cutoff at 41 applies to all records before 41 in that partition, including other customers' records. I would use the operation only for an approved partition-wide cutoff whose effect on replay is understood. For a per-customer request I would suppress the data in downstream projections and design topic payloads and retention so sensitive content has a manageable lifetime. I would verify individual partition results, then test consumers whose saved offsets are below the new boundary. Their recovery policy determines whether they reset or fail.”

**Example:** Partition 2 has tenant A at offset 39, tenant B at 40, and tenant C at 41. `RecordsToDelete.beforeOffset(41)` covers both 39 and 40. Offset 41 is outside that requested prefix.

**Deep dive / verification:** Check per-partition outcomes and the resulting start offsets. Inject a partial failure and verify that the operations record retains each partition’s progress. Logical unreadability at the broker does not establish physical erasure from storage, derived views, or prior exports.

**Follow-ups:** Does advancing a consumer group's offset achieve the same result? The group's position controls where that group resumes reading. Other groups can still seek to records in the accessible log.

**Primary references** [Kafka 4.0 Admin.deleteRecords](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/admin/Admin.html#deleteRecords(java.util.Map)) and [Kafka 4.0 per-partition outcomes](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/admin/DeleteRecordsResult.html).

---

**8. How do you keep a late index rebuild from recreating an erased document?**

**Say aloud:** “A projection is a derived view of source data, such as a search index. A late rebuild can write from an older snapshot after a delete removed the indexed document. I would assign each resource incarnation monotonically increasing revisions and give the deletion a revision in the same sequence. The projection needs a durable per-document revision, even after deletion. I would apply a change only when its revision advances that state, using one atomic update for the revision and projected content. The marker must survive retries, index rebuilds and any interval in which old work can return. I would route both incremental updates and bulk rebuilds through that rule. When the last stale writer can be ruled out, I can reconsider how long the marker needs to remain.”

**Example:** Delete revision 18 removes document 42. A rebuild carrying update revision 17 is rejected. A legitimately recreated document gets a fresh incarnation ID, so an old event cannot mutate it.

**Deep dive / verification:** Define the index visibility boundary separately. If propagation is asynchronous, a read path that promises immediate suppression must consult authoritative lifecycle state, including counts or previews that can reveal the document. Test delete-before-upsert, upsert-before-delete, marker eviction and duplicate deliveries.

**Follow-ups:** Could we keep only timestamps? A wall clock can move or differ between hosts. Use revisions assigned by the authoritative writer, and make generation changes explicit.

---

**9. What happens to a previously issued S3 download URL after application access is revoked?**

**Say aloud:** “A presigned URL is a time-limited bearer capability, so anyone who possesses it can use it within the permissions and lifetime of the signature. S3 handles that request directly. Removing a grant from the application database therefore does not by itself invalidate a URL that the service already issued. I would use a private bucket and short expirations for ordinary access. If the product promises immediate denial of new downloads after revocation, I would put authorization in the download path and check current access there, or provide a storage-side denial for the affected request. I would define what happens to downloads already in flight and test both direct access and any cache that serves copies.”

**Example:** A URL issued at 10:00 with a five-minute lifetime can still authorize a new request after a 10:01 app-only revocation, assuming the credentials, object and S3 policies still permit it. A gateway that checks current grants at 10:02 can deny a new request.

**Deep dive / verification:** S3 checks expiry when the request is made. A download started before expiry can continue, while reconnecting after expiry can fail. Verify behavior with the exact object version and any cache layer. Removing one path or stopping a new download cannot recall bytes a client already received.

**Follow-ups:** What if signing credentials are revoked first? The URL expires when those credentials are no longer valid. Revoking shared signing credentials can also affect unrelated URLs, so its scope matters.

**Primary reference** [Amazon S3 presigned URL expiration and policy controls](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).

---

**10. How can a restore prove it will not republish erased evidence?**

**Say aloud:** “I would restore into an isolated environment with public reads and outbound publication disabled. The backup may predate accepted erasures, so I need a deletion ledger with independent durability and stable resource identities. I would record the snapshot's known deletion position, replay every missing deletion through a captured boundary, and verify the restored database, object references and data used to rebuild search. Then I would close the gap between validation and cutover, either by briefly pausing deletion acceptance or by keeping the restored system behind an authoritative deny check until it catches up. If I cannot prove the ledger is complete through the cutover boundary, I would leave the affected data quarantined and report the lost recovery capability.”

**Example:** A Monday snapshot has applied ledger entries 1–300. On Thursday, the ledger has accepted 312 and an erased attachment from entry 309 is back in the restored database. Apply 301–312, check the attachment and its derivatives, and account for entries accepted during final synchronization.

**Deep dive / verification:** The position must certify a contiguous applied prefix or have enough metadata to identify gaps. A partitioned ledger may need one boundary per partition. Test a stale ledger backup, a gap, a late request before traffic switches, and an attempted side effect from the isolated restore.

**Follow-ups:** How long should deletion markers be recoverable? Cover the oldest recoverable snapshot and replay input plus their restoration windows. Retain enough metadata to suppress the resource while minimizing retained sensitive information.

---

**11. Find all affected exports when a source is erased**

**Say aloud:** “I would model each artifact as a vertex and draw an edge from a derived artifact to each input it used. An export is affected when following those dependency edges can eventually reach an erased source. To find all affected exports in one pass, I would reverse the edges and start a traversal from every erased source. As soon as I discover an artifact, I mark it seen and put it in the queue. Each step then visits artifacts that directly used the current one. This handles cycles and shared dependencies without duplicate output. The result is the set of potentially affected exports, and I would verify it against a direct dependency search on small graphs.”

**Example:** `exportA → summary → attachment`, `exportB → summary`, and `exportC → other`. Starting from the attachment on reversed edges finds exports A and B. If the input is empty, there are no affected exports.

```text
reverse edges: input -> dependent
seen = distinct(erasedSources)
queue = all entries in seen
while queue is not empty:
    input = queue.popFront()
    for child in reverse[input]:
        if seen.add(child):
            queue.pushBack(child)
return exports in seen
```

**Deep dive / verification:** Building the reversed adjacency lists costs O(V + E) time and space. Once built, each query visits only reachable vertices and their reverse edges, with an O(V + E) worst case. Test incoming dead ends, cycles, duplicate edges and erased sources that are themselves exports. The answer proves reachability in the graph supplied. Incomplete lineage needs a separate unknown state.

**Follow-ups:** What if one of the two inputs is redundant? Reachability still marks possible impact. To prove the output is unaffected, model or evaluate whether alternate inputs preserve the output or remove all traces of the erased data.

---

**12. Reduce recursive purge requests to the minimal set of paths**

**Say aloud:** “Assume each request names a canonical path in one tenant's hierarchical store and removing a path also removes every descendant. I would build a trie, which is a tree whose edges represent individual path components. I mark nodes that were requested, including the root if it was requested. Then I traverse from the root. On reaching a marked node I emit that path and skip its subtree, since every requested descendant is covered by that removal. Two independent branches have no common requested ancestor, so each needs its own request. I would compare components as tokens and test repeated inputs, sibling names with common prefixes, and parent requests that arrive after their children.”

**Example:** Requests `/cases/7/a`, `/cases/70`, and `/cases/7` reduce to `/cases/7` and `/cases/70`. The component `7` is distinct from `70`. The output only selects from the input requests.

```text
for parts in requests:
    node = trie.insert(parts)
    node.requestedPath = parts
stack = [trie.root]
while stack is not empty:
    node = stack.pop()
    if node has requestedPath:
        emit node.requestedPath
    else:
        push children onto stack
```

**Deep dive / verification:** With hash-based child lookup this costs expected O(S) time and O(S) working storage for S equal to the number of input components plus the number of requests, assuming bounded component lengths and storing references to original paths. Include text length in the cost for unbounded tokens and include emitted bytes if serializing. Reject mixed tenants before combining requests. The algorithm assumes a tree of canonical identifiers with no links or aliases.

**Follow-ups:** Can this operate on arbitrary object-store keys? Only if the application defines and enforces that component hierarchy and its recursive deletion semantics. A raw string prefix can match a neighboring key or span a boundary.

# Coverage and next set

This set covers Java object identity, cross-thread publication, mapped resources, Spring Boot conditions, Hibernate restrictions, deferred foreign keys, Kafka prefix deletion, search rebuilds, signed downloads, restore cutover, graph reachability, and path reduction.

The next set will examine selective recovery when the deletion ledger is unavailable or two recovery sources disagree on how far deletion has progressed.
