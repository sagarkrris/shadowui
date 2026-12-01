# Set 45 — Restart behavior and recovery evidence

1 December 2026 · S45-Q01–S45-Q12

Assume Java 21 and HotSpot, Spring Boot 3.5, Jakarta Persistence 3.2, PostgreSQL 17, Kafka 4.0 with the classic consumer group protocol, and Kubernetes 1.36 where named. The operational examples are illustrative. The coding exercises specify algorithms in pseudocode.

**1. A checkpoint writer serializes the same Java object twice and reads the old value both times. Why?**

**Say aloud:** “An ObjectOutputStream preserves references within an object graph, including when two writes refer to the same object. It assigns a handle, which is a stream identifier for an object it has already sent. If I mutate that object and write it again to the same stream, the writer can emit a reference to the first object instead of sending its updated fields. I would check whether the storage format wants shared identity or independent observations. For independent observations in an existing trusted stream, I can reset the stream between writes after capturing a coherent snapshot. That makes the next write serialize the object again. I would test the two decoded values and document that the serialization boundary still needs a separate durability policy.”

**Example:** Write a mutable serializable list containing A. Append B and write the same list again. The reader can see the same list containing A twice. With a stream reset between writes, the second list contains A and B.

**Deep dive / verification:** Test identity and values in both versions of the stream. Resetting sacrifices cross-record reference compression and may increase bytes written. Capture the snapshot under the object's synchronization policy if another thread can change it. For new long-lived checkpoints, prefer a versioned data format with explicit framing and compatibility rules.

**Follow-ups:** Does `writeUnshared` give each referenced object fresh state? Its special treatment applies to the root object. Referenced objects can still use existing handles.

**Primary reference:** [Java 21 ObjectOutputStream](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html).

---

**2. A Java supervisor sees its child exit. What can it conclude before starting a replacement?**

**Say aloud:** “I keep the Process returned when I launch the child, so I can observe the lifecycle of that specific child. Its onExit future completes when the child terminates, and I can inspect the exit code on the Process. A PID is an operating-system process identifier that can be reused, so looking up the same number later can identify a different process. Even successful exit only tells me what the worker reported. A business result needs durable evidence, and a child can also leave descendants running. Before starting a replacement, I reconcile the durable job record and check the ownership protocol if only one worker may act. That leaves me with separate answers for child exit, business success, and safe replacement.”

**Example:** A compressor writes a segment, then exits before updating the job table. The supervisor observes exit and checks for the expected segment and its verified completion record before scheduling another attempt.

**Deep dive / verification:** Test nonzero exit, loss of the supervisor, and a child that spawns a descendant. A fresh PID lookup after a supervisor restart cannot reconstitute the original identity reliably. Keep durable job identity separate from process identity, and use operating-system supervision for process-group cleanup when required.

**Follow-ups:** Does cancelling the onExit future kill the process? No. Termination is a separate action, and the supervisor should observe actual exit afterward.

**Primary references:** [Java 21 Process](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Process.html) and [ProcessHandle](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ProcessHandle.html).

---

**3. A JVM disappears and there is no Java exception in the application log. Which evidence do you collect first?**

**Say aloud:** “I start with the runtime's termination evidence for that exact instance, such as an exit reason, restart timestamp, and host events. A HotSpot fatal-error log is a diagnostic file that can identify an unrecoverable VM error, including the failing thread and native frame. A forced kill can prevent the VM from writing that file, so its absence leaves several possible causes. If a fatal log exists, I keep it with the precise Java build, deployment version, and relevant native library versions. Then I correlate the failing frame with repeated incidents before assigning a root cause. If the runtime reports a memory kill, I check container and host memory evidence first. That keeps investigation focused on the component that actually observed the failure.”

**Example:** One replica leaves an `hs_err_pid` report with a native frame in a compression library. Another has only a container memory limit event. These cases lead to different investigations.

**Deep dive / verification:** Configure a writable diagnostic location with finite storage and restricted access. Validate collection through a disposable child process and simulated artifacts or termination events. A fatal log can be partial, and a frame in a library supplies a lead rather than proof of fault.

**Follow-ups:** Would a heap dump substitute for the fatal-error log? A heap dump describes Java objects and their references. A fatal log gives crash-time thread, process, and native-frame evidence. Their usefulness depends on the failure.

**Primary references:** [HotSpot fatal-error log](https://docs.oracle.com/en/java/javase/21/troubleshoot/location-fatal-error-log.html) and [Java 21 crash troubleshooting](https://docs.oracle.com/en/java/javase/21/troubleshoot/troubleshoot-system-crashes.html).

---

**4. A Spring Boot release loops on an incompatible local state version. How do you make the startup failure actionable?**

**Say aloud:** “A failure analyzer is a Spring Boot extension that turns a startup exception into a description and an action an operator can use. I would first validate the local state where the application loads it and throw a specific exception if its format is unsupported. Then I would add an analyzer for that exception and include the observed and supported format versions with the approved migration path. I would run the check before opening admission to traffic and let the exception fail startup. I would keep the analysis local and quick because it must work when the application context has failed. For verification I would launch the packaged application with a compatible fixture and an incompatible one, checking the failed process status and the operator-facing message.”

**Example:** State format 7 is present and the rolled-back binary supports formats 5 and 6. The startup report says which version it found and points to the compatible release or documented migration.

**Deep dive / verification:** Ensure the validation actually runs during startup even if lazy bean initialization is enabled. Keep credentials, record contents, and sensitive paths out of descriptions. A custom analyzer improves one known failure; retain exception evidence for unexpected startup failures and diagnose forced termination through the platform.

**Follow-ups:** Should the analyzer migrate the state? Keep it diagnostic. A migration needs separately defined ownership, retry behavior, and validation, especially when more than one process is starting.

**Primary reference:** [Spring Boot 3.5 startup failure and lazy initialization](https://docs.spring.io/spring-boot/3.5/reference/features/spring-application.html#features.spring-application.startup-failure).

---

**5. An invoice import finds gaps in sequence-generated JPA IDs after recovery. Do the gaps prove invoices are missing?**

**Say aloud:** “A sequence is a database object that issues numbers. A JPA sequence generator uses them to allocate entity identifiers. PostgreSQL does not return an allocated number to the sequence when the transaction rolls back. Provider allocation blocks can also leave unused numbers when a process stops. So a gap alone tells me nothing about which invoices should exist. I would compare the durable source invoice identities with the rows actually committed and investigate any source identity that lacks a matching result. If the business needs consecutively numbered issued documents, I would model that as a separate invariant, scoped to the relevant series and assigned in the same transaction as issuance. That adds contention and needs explicit rules for cancellations and corrections.”

**Example:** Transaction A obtains 41 and aborts. B commits ID 42. Recovery can correctly find 42 without 41. Reconcile by supplier and source invoice number instead.

**Deep dive / verification:** Even with allocation size one, rollback can leave a gap. Concurrent transactions can allocate IDs in one order and commit in another. Test rolled-back insertion, reversed commit order, and a retry of the same source identity under its database uniqueness constraint.

**Follow-ups:** Can the exporter use its highest observed ID as a safe progress marker? A lower ID can commit afterward. Use a source mechanism that supplies a commit-aware position or an explicit durable work list.

**Primary references:** [Jakarta Persistence 3.2 sequence generator](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2) and [PostgreSQL 17 sequence functions](https://www.postgresql.org/docs/17/functions-sequence.html).

---

**6. A PostgreSQL commit was acknowledged before failover. Which standby can you safely promote?**

**Say aloud:** “A standby is a replica that receives the primary's write-ahead log, the record of changes used for recovery. With synchronous standbys configured and synchronous_commit set to on, a successful commit waits for the required standby acknowledgments that its log was flushed to durable storage. The guarantee applies to the standbys that satisfied the policy for that commit. Promotion still has to select a candidate with the required log on the correct history and prevent the old primary from accepting writes. I would check whether the failover controller can establish that evidence and define what happens when it cannot. Waiting for synchronous replication trades write latency and availability for durability. I would verify the full policy with a failover drill and client-side records of acknowledged writes.”

**Example:** Standby A acknowledged the log for invoice 42. Standby B is asynchronous and behind. Promoting B based only on an alive health check may lose an acknowledged invoice.

**Deep dive / verification:** `remote_write` waits for receipt and writing on the standby without requiring a durable flush there. `remote_apply` additionally waits for replay, which is useful when visibility on a synchronous standby is required. Check per-transaction settings, membership changes, and a failover with the most current candidate unavailable.

**Follow-ups:** Does requiring any one of two standby acknowledgments make either one equally safe for promotion? An individual commit can be acknowledged by only one standby. Candidate selection still needs evidence of the required history and progress.

**Primary references:** [PostgreSQL 17 synchronous commit levels](https://www.postgresql.org/docs/17/runtime-config-wal.html#GUC-SYNCHRONOUS-COMMIT) and [synchronous replication](https://www.postgresql.org/docs/17/warm-standby.html#SYNCHRONOUS-REPLICATION).

---

**7. A Kafka worker restarts frequently. When does static group membership help, and when does it slow recovery?**

**Say aloud:** “A consumer group divides partitions among worker instances. Static membership gives each instance a stable group instance ID, for example a deployment ordinal assigned to a single worker slot. A member that returns promptly with the same identity can avoid reassignment during a brief restart, which helps if reassignment is expensive. The cost is that a genuinely lost member can leave its partitions waiting until the session timeout, when the coordinator stops treating it as present. I would choose the timeout from measured restart times and the maximum partition stall we can tolerate. I would also prevent simultaneous reuse of an ID during rollout and verify committed offsets and duplicate effects separately. Static membership helps with assignment churn. It leaves application recovery semantics to the processing design.”

**Example:** A worker usually restarts in five seconds. A 45-second classic session timeout can accommodate that restart, but a truly lost worker can leave its partitions idle until expiration measured from its last heartbeat.

**Deep dive / verification:** Test a short restart, a permanent loss, and overlapping instances with the same ID under the actual group protocol. Record assignment changes, partition lag, duplicates, and the time to resume useful processing.

**Follow-ups:** What happens if the worker exceeds the poll interval while heartbeats were healthy? With this static membership and classic protocol, the poll timeout stops heartbeats and assignment can remain until the session expires.

**Primary reference:** [Kafka 4.0 consumer group settings](https://kafka.apache.org/40/configuration/consumer-configs/).

---

**8. A replacement pod is repeatedly killed while reopening a large local index. How do you separate slow startup from a stalled service?**

**Say aloud:** “A startup probe checks whether a container has finished starting. While that probe is configured and has yet to succeed, Kubernetes holds back the liveness and readiness probes. I would use a startup signal that becomes successful when the index has reached a usable state and size its retry budget from measured cold recovery time. After startup, readiness controls traffic eligibility and liveness detects a process that needs a restart. A temporary upstream outage can make a replica unsuitable for traffic while leaving local progress healthy. I would avoid making such outages trigger repeated liveness failures across the fleet. I would test a cold start with a large index and a deliberately stalled initialization so the two cases have observably different outcomes.”

**Example:** Cold index recovery takes 70 seconds. A startup probe whose tested failure window is about 100 seconds lets that recovery finish. A recovery that never makes the probe succeed is eventually restarted.

**Deep dive / verification:** Include probe timeouts and scheduling variation when measuring the failure window. Kubernetes does not turn probe settings into an exact wall-clock deadline. Ensure a permanently incompatible index produces a useful diagnostic and an actionable rollout signal instead of repeated blind retries.

**Follow-ups:** Should the startup probe replace readiness after the first success? It stops checking after success. Ongoing readiness can still remove a running pod from service when it cannot handle requests.

**Primary reference:** [Kubernetes 1.36 container probes and lifecycle](https://v1-36.docs.kubernetes.io/docs/concepts/workloads/pods/probes/).

---

**9. Support requests a raw process dump after a JVM crash. How do you preserve evidence and limit exposure?**

**Say aloud:** “A core dump is a snapshot of process memory and execution state. It can include credentials, customer records, or plaintext from requests, which makes it more sensitive than an ordinary service log. I would start by deciding which evidence the investigation needs. A restricted crash report with build metadata and stack information may answer the first question. If a dump is necessary, I would capture it in an approved encrypted store with narrow time-limited access, log transfers, and retain it under the incident's policy. I would verify who can retrieve the artifact and which copies exist. For routine collaboration I would share a reviewed summary. That preserves the evidence while reducing the number of people and systems that see raw process memory.”

**Example:** The storage operator grants two incident responders temporary access to an encrypted core from one replica. A debugger extracts the native stack, and only the reviewed stack is attached to the incident.

**Deep dive / verification:** Preserve the original under the applicable incident policy and track its digest and handling history. A checksum can detect later alteration against a trusted record; it cannot enforce confidentiality. Test collection with synthetic sensitive data and verify access, audit, and expiration from both permitted and unpermitted accounts.

**Follow-ups:** Does rotating credentials make a shared dump safe? Rotation can reduce future use of those credentials. The dump can still expose historical data and other secrets, so its access controls still matter.

**Primary references:** [Java 21 crash files](https://docs.oracle.com/en/java/javase/21/troubleshoot/troubleshoot-system-crashes.html) and [NIST SP 800-86 incident forensics guidance](https://csrc.nist.gov/pubs/sp/800/86/final).

---

**10. A cluster allows one pod eviction at a time. Why did a rollout during a node failure still run short of capacity?**

**Say aloud:** “A PodDisruptionBudget limits voluntary evictions through the Kubernetes Eviction API. Losing a node is involuntary, and a Deployment rolling update uses its own availability and surge settings. The disruption budget can account for pods that are already unavailable, but it cannot stop a node from failing or directly limit the Deployment's update actions. I would size the rollout and the workload for the failures that can coincide. That means checking actual serving capacity, spreading replicas across failure domains, and making room to schedule replacement pods. I would rehearse losing a node during a rollout and measure healthy capacity, not just the replica count. A stricter eviction budget can protect maintenance operations, but has limited value when the scheduler cannot place replacement capacity.”

**Example:** Six replicas need five serving replicas for peak load. A Deployment makes one unavailable during an update. An unrelated node failure takes a second one offline, so only four are serving even if the eviction budget requires five.

**Deep dive / verification:** Check that allowed surprise losses fit within the capacity margin after rollout disruption, and consider losses of several colocated replicas. A surge setting needs spare schedulable resources, and a replica in startup supplies no immediate serving capacity. Verify with load and disruption together.

**Follow-ups:** Would a policy allowing zero voluntary evictions solve this? It can block ordinary node drains through the Eviction API. The Deployment and involuntary losses still require their own capacity controls.

**Primary reference:** [Kubernetes 1.36 disruptions and workload budgets](https://v1-36.docs.kubernetes.io/docs/concepts/workloads/pods/disruptions/).

---

**11. Two recovery histories share runs of matching checkpoint IDs. How do you find their longest contiguous match?**

**Say aloud:** “I assume exact equality of checkpoint IDs and that I need the length and the starting position in each history. I compute the length of the matching run ending at each pair of positions. If the two IDs match, that length is one plus the length ending one position earlier in both histories. If they differ, a contiguous run ending there has length zero. This is dynamic programming, meaning I reuse smaller answers to compute larger ones. I keep the best endpoint pair, then subtract the length to recover both starts. I can store one row and scan its positions backward so each diagonal still belongs to the previous row. I define a tie rule and return an empty result when no IDs match.”

**Example:**

```text
A = [7, 4, 6, 4, 8]
B = [9, 4, 6, 4, 1]
Longest match = [4, 6, 4], starting at index 1 in each history.
```

**Deep dive / verification:** For one-based positions `i` and `j`, assign `row[j] = row[j - 1] + 1` on equality while descending in `j`, and zero otherwise. Track zero-based starts `i - length` and `j - length`. On equal nonzero lengths use the smaller start in A, then in B. Time is O(n × m), and storage can be O(min(n, m)) by using the shorter sequence for columns and translating coordinates. Compare with brute force on short sequences including repeated IDs, empties, and tied runs.

**Follow-ups:** Does the match certify that two histories represent equivalent system state? It proves equality of the selected ID run. A state comparison also needs IDs with the right namespace and semantics, plus evidence for the state itself.

---

**12. Links fail one at a time during an incident. Can you answer all connectivity queries without rebuilding the graph after every failure?**

**Say aloud:** “I assume a fixed set of vertices and undirected links, and that I have the whole list of removals and connectivity queries before computing the answers. A disjoint-set structure keeps groups of connected vertices and supports merging two groups. It cannot conveniently split a group. I build the graph after the final removal, then walk the incident backward. Each effective removal becomes a link addition, so I can merge the two endpoints. At each query I check whether its vertices belong to the same group, and I return the answers in the original order. I track links by identity and record which deletions changed the graph. That handles parallel links and repeated deletion requests without accidentally restoring the wrong connection.”

**Example:**

```text
Initial links: a = X–Y, b = X–Y, c = Y–Z.
Remove a, query X–Z, remove b, query X–Z, remove b, query X–Z.
Answers in incident order: yes, no, no.
```

**Deep dive / verification:** Assume removals refer to known edge IDs and queries refer to known vertices. First sweep forward and mark each removal that changes an active edge to absent. Union the edges still active at the end. In the backward sweep, restore only marked removals. With V vertices, E initial links, and K operations, union by size plus path compression gives O(V + (E + K) α(V)) time amortized, where α is the slowly growing inverse Ackermann function. With dense integer edge IDs, active flags, operation marks, union state, and answer storage take O(V + E + K) space. Compare against a fresh graph traversal per query, including self-links, parallel links, repeated removals, and disconnected vertices.

**Follow-ups:** What if removals and queries must be answered as they arrive? This reversal depends on knowing future operations. An online design needs different connectivity machinery or must pay for recomputation.

**Primary reference:** [Tarjan’s analysis of the union-find bound](https://collaborate.princeton.edu/en/publications/efficiency-of-a-good-but-not-linear-set-union-algorithm/).

---

**Topic coverage:** S45-Q01 serialization handles, Q02 process identity and exit, Q03 HotSpot crash evidence, Q04 Spring Boot startup diagnostics, Q05 JPA sequence gaps, Q06 promotion and commit durability, Q07 Kafka static membership, Q08 startup probes, Q09 diagnostic data protection, Q10 disruption and rollout capacity, Q11 contiguous history matching, and Q12 offline connectivity. The catalog now spans 556 questions across 45 sets.

**Next set builds on:** Apply the recovery boundaries to data and protocol evolution. Practise deciding which stored versions a replacement can read, which compatibility promises an older binary can keep, and how to verify a rollback against durable evidence.
