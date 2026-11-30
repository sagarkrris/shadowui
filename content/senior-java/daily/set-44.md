# Set 44 — Deadline-limited shutdown and ownership transfer

30 November 2026 · S44-Q01–S44-Q12

Assume Java 21, Spring Framework 6.2, Jakarta Persistence 3.2, and Spring for Apache Kafka 3.3 where named. A drain closes admission to new work and gives admitted work time to finish. The examples are illustrative. The coding exercises use pseudocode.

**1. A dedicated Java writer is asked to stop. What authorizes another thread to reuse its scratch buffer?**

**Say aloud:** “I would first identify who can still access the buffer. Suppose exactly one started writer owns it and never gives its reference to another thread. I can request interruption and wait for that writer with Java 21’s duration-based join. It returns true when the thread has terminated. If the wait returns false, I leave the buffer with the writer and report that shutdown is still incomplete. The Java memory model also gives the observer visibility of the writer’s actions when it detects termination through join. That helps if we inspect a cleanup record written by the worker. I would still read a separate outcome for success or failure. A writer can terminate after an exception, and termination says nothing about an independent remote write.”

**Example:** A 40 ms join returns false while the writer is still using the buffer. A later join returns true, so the buffer owner may reclaim it after checking whether cleanup succeeded.

**Deep dive / verification:** Termination is sufficient for exclusive access only under the ownership assumption. Use latches to hold the writer before its final write and verify that a zero-duration join reports false there and that a positive wait sees the final state after orderly release.

**Follow-ups:** What happens with a zero timeout? The duration overload performs a termination check without waiting. The older `join(0)` waits indefinitely for a started thread.

**Primary references:** [Java 21 Thread.join(Duration)](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Thread.html#join(java.time.Duration)) and [Java 21 memory model](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5).

---

**2. A scheduler is waiting to shut down because one retry is due in an hour. Which policy controls that retry?**

**Say aloud:** “A one-shot task is scheduled to become eligible once, after a delay. With ScheduledThreadPoolExecutor, the default allows already scheduled delayed work to execute after orderly shutdown. The separate periodic-task policy stops future repetitions by default, so changing that setting would not fix this retry. If the local timer is only a convenience and the retry is safely recorded elsewhere, I would disable execution of still-delayed tasks after shutdown. When that policy is false, shutdown cancels tasks whose delay has not elapsed. An eligible or running task may still need to finish, so I would also bound the wait and track the job separately from the timer. I would test with a far-future retry and an already-running task.”

**Example:** The scheduler holds a retry for job J7 due at 11:00. At 10:00, shutdown cancels the still-delayed timer under the new policy. A replacement scheduler can find J7 from its durable due time.

**Deep dive / verification:** This policy trades local delivery for bounded control over delayed work. A queue of eligible work can still take time. Verify cancellation of the scheduled future and verify the replacement can recover the job exactly once at the business-effect layer.

**Follow-ups:** Is setting the policy enough if the retry exists only in memory? No. Persist the retry during normal operation or make the loss an explicit part of the contract.

**Primary reference:** [Java 21 ScheduledThreadPoolExecutor shutdown policies](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ScheduledThreadPoolExecutor.html#shutdown()).

---

**3. A FutureTask completion callback closes a file, but the cancelled task is still using it. Which event should own cleanup?**

**Say aloud:** “A FutureTask has an externally visible result state. Its done method runs when that future reaches a terminal state, including cancellation. Cancellation can make the future terminal before a running callable has reacted to interruption and unwound. I would therefore put the file lifetime inside the callable and close it when control leaves that scope, including when the work fails. Then a never-started callable never opens the file, and a started callable keeps it through cleanup. If the drain coordinator needs proof the active work has exited, I would give it a separate signal after cleanup or observe executor termination when it owns that executor. I would test both cancelling before admission to the body and cancelling while the file is still in use.”

**Example:** The task is held behind a test latch after opening a file. Cancellation completes its future. The file is closed only when the test lets the callable leave its resource scope.

**Deep dive / verification:** Use bounded waits and capture cleanup failure separately. If a resource must be allocated before scheduling, add an explicit ownership handoff that accounts for rejection, cancellation before start, and successful start. A callable-owned scope is simpler when the resource can be acquired there.

**Follow-ups:** Does cancel with interruption enabled force user code to exit? It requests interruption of a running task. Cleanup still depends on how the operation responds.

**Primary reference:** [Java 21 FutureTask cancellation and done](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/FutureTask.html).

---

**4. Three shutdown phases each wait for five seconds. How do you keep the whole wait within one five-second budget?**

**Say aloud:** “A phase timeout limits one wait, while a drain budget covers the whole sequence. I would capture a monotonic elapsed-time reading before the first phase and give each later wait only the remaining time. In Java I can subtract the start reading from the current nanoTime reading, then subtract that elapsed time from the budget and clamp it at zero. The readings are meaningful together within this JVM. If admission and worker drain consume most of the budget, I skip optional waiting and follow the policy for incomplete work. I would reserve time for mandatory final steps and measure the entire shutdown, including calls outside the waits. This limits the time requested from cooperating operations. A blocking operation with no timeout can still overrun it.”

**Example:** A 5 s budget spends 1.2 s closing ingress and 3.1 s draining workers. The final phase can request at most 0.7 s of waiting, minus time spent between phases.

**Deep dive / verification:** Use bounded, validated durations and preserve the units when converting to APIs with coarser precision. Inject a monotonic time source to exercise budget exhaustion, rounding, and signed wraparound. In APIs where zero means wait indefinitely, skip the blocking call when expired.

**Follow-ups:** Can I send a nanoTime reading in an RPC header? Its origin is local. Send a bounded remaining duration or define a wire deadline with explicit clock assumptions.

**Primary reference:** [Java 21 System.nanoTime elapsed-time arithmetic](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/System.html#nanoTime()).

---

**5. A service reports zero work at shutdown while a request is halfway through admission. How would you close that race?**

**Say aloud:** “I would define admission as the instant the service takes responsibility for the request. An open flag and a separate active count leave a gap if a request checks the flag before close and increments after the drain sees zero. I would protect both with the same lock. Admission reserves a ticket while open. Closing flips the flag under that lock. From that point, the drain waits for previously reserved tickets, including ones whose work has not started. Every owner releases its ticket exactly once after completion or a failed handoff. If the executor rejects a ticketed task, the submitting thread releases the ticket and returns the defined failure. I would make the schedule in the bug a deterministic test and verify that we cannot report drained early.”

**Example:** Request A reserves a ticket and pauses before submitting. Closing sees one outstanding ticket. Request B arriving after close is rejected. If A then fails to submit, releasing A's ticket allows the waiter to proceed.

**Deep dive / verification:** Keep external calls outside the lock. The state update is constant work, with contention at the admission boundary. Use a condition that rechecks the count under the lock, including after wakeups. If queue policy can silently discard work, either remove it or reconcile those tickets explicitly, including forced shutdown.

**Follow-ups:** Can admitted tasks create child tasks? Define that policy up front. One option is for the parent ticket to stay active until every allowed child finishes, with bounded child admission.

**Primary references:** [Java 21 synchronization and visibility](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5) and [Condition waiting contract](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/Condition.html).

---

**6. Two JVM shutdown hooks depend on each other finishing first. Can registration order make the sequence safe?**

**Say aloud:** “A shutdown hook is a registered thread the JVM starts during its normal shutdown sequence. Hooks start in unspecified order and can execute concurrently. I would replace the two interdependent hooks we own with a single bounded coordinator, or move the ordered work into the application lifecycle and leave the hook as an entry point. For example, stop publishers before asking the shared telemetry sink to flush and close. I would avoid waiting on other hooks or assuming another library’s hook has left a resource available. Each stage needs a remaining budget and a defined outcome if that budget expires. I would test shutdown in a separate process with a bounded supervisor. Work that must survive abrupt termination needs durable recovery during regular operation.”

**Example:** The listener stops accepting publishers before the sink flush starts. A blocked flush exhausts its budget and records an incomplete outcome when the diagnostic channel permits.

**Deep dive / verification:** A hook that never returns can hold up normal JVM shutdown. Forced process termination can prevent cleanup code from running at all. Test both a normal exit and a forced stop, and verify recovery based on durable records in the latter case.

**Follow-ups:** What if a vendor library registers its own hook? Use its documented lifecycle control when available. Treat its hook ordering as outside your control.

**Primary reference:** [Java 21 Runtime shutdown sequence](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Runtime.html#shutdown).

---

**7. Spring starts stopping a shared client while an asynchronous publisher is still draining. How would you order those components?**

**Say aloud:** “A SmartLifecycle phase is a number Spring uses to order lifecycle components. Startup goes from lower phases to higher ones, and shutdown reverses that order. For two independently phased components, I put the publisher above the client so the publisher gets its stop opportunity first. An explicit bean dependency takes precedence, and equal phases give me no ordering guarantee. For asynchronous shutdown, the publisher’s stop method receives a callback. I run it only when the publisher has actually stopped using the client. I would bound that operation and expose a separate failure outcome when work remains. Since Spring also limits how long it waits per phase, I would check the whole context budget and make the timeout path safe for a client that may now close.”

**Example:** A publisher at phase 200 and a client at phase 100 stop in that order during normal context shutdown. A latch-held publisher verifies the client remains usable until the publisher reports completion within the phase limit.

**Deep dive / verification:** Verify actual bean relationships and lifecycle implementation, including the framework timeout path. Keep the asynchronous stop coordinator runnable while its dependencies are shutting down. The phase callback represents completion of stopping the component. It does not certify success of all work.

**Follow-ups:** Can I invoke the callback when I enqueue the shutdown request? That tells Spring the component has already stopped. A dependent operation may still need its client after Spring moves to the next phase.

**Primary references:** [Spring Framework 6.2 SmartLifecycle contract](https://raw.githubusercontent.com/spring-projects/spring-framework/v6.2.19/spring-context/src/main/java/org/springframework/context/SmartLifecycle.java) and [DefaultLifecycleProcessor phase timeouts](https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/context/support/DefaultLifecycleProcessor.html).

---

**8. A JPA worker flushes and releases its drain ticket, then commit fails. Where should the ticket be released?**

**Say aloud:** “Flush sends pending persistence changes to the database within the transaction. Commit is the point where that transaction completes successfully. The worker should hold its active ticket through transaction completion because rollback and commit can still need the database connection. In a worker that owns its transaction, I would wrap the entire transaction execution in the ticket scope, account for its result, then release the ticket in a finally block. For a worker joining an outer transaction, return from the inner method may precede commit. I would make the outer scope own the ticket or use the transaction manager’s completion signal with a clear cleanup boundary. I would record committed, rolled back or unknown separately from the fact that the worker finished running.”

**Example:** A report row flushes successfully. At commit, the database rejects a deferred constraint. The outer worker records failure and releases its ticket after the transaction call exits.

**Deep dive / verification:** If using Spring synchronization, `afterCompletion` reports a transaction outcome but transaction-bound resources may still be accessible at callback time. If zero tickets permits closing the pool, prefer counting through the owning transaction call and its cleanup. Test rollback, commit-time failure, and a participant inside an outer transaction.

**Follow-ups:** What if the connection drops while commit is in flight? Treat the outcome as unknown until authoritative reconciliation by stable operation ID. Avoid retrying an effect blindly based on the exception.

**Primary references:** [Jakarta Persistence 3.2 transaction and flush rules](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2) and [Spring transaction completion callbacks](https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/transaction/support/TransactionSynchronization.html#afterCompletion(int)).

---

**9. A Spring Kafka record listener keeps calling handlers after a stop request. What determines the stopping boundary?**

**Say aloud:** “A poll can return several records in one batch even when the listener receives one record at a time. In Spring Kafka 3.3, the default container stop behavior processes records from the previous poll. For a synchronous record listener, stopImmediate changes the boundary to the current record. I would first bound that record’s processing time, because the option does not preempt its handler. Then I would choose the trade-off deliberately. Finishing the poll can reduce later redelivery, while stopping after the current record can improve shutdown latency. I would check the actual committed position under the configured acknowledgment mode and verify broker-visible progress. If the listener delegates work, I would independently track that work through shutdown, because the container only controls its own listener execution.”

**Example:** The poll returns offsets 40 through 49. A stop is observed while 42 is being handled. With immediate stop, the record listener can finish 42 and stop dispatching the remainder of that poll.

**Deep dive / verification:** Under stable assignment with a synchronous record listener and record acknowledgment, test against a broker with the handler held at 42. Check which records are dispatched and which offsets are committed. A restart resumes from its committed position, assuming the same group and retained offsets.

**Follow-ups:** Does the stop method returning prove all consumers finished? Its blocking wait is bounded by the container’s shutdown timeout. Observe actual consumer termination and account for owned work separately.

**Primary reference:** [Spring for Apache Kafka 3.3 listener container properties](https://docs.spring.io/spring-kafka/reference/3.3/kafka/container-props.html).

---

**10. All workers are occupied when a replica starts draining. How much queued work can it promise to finish?**

**Say aloud:** “I would distinguish a service-time estimate from an enforced upper bound. Suppose four workers are all busy, no new tasks can enter, and each task occupies a worker for at most two seconds, including any downstream wait and cleanup. After reserving one second of a seven-second grace period for final teardown, I have six seconds for worker activity. Each worker can finish its current job and two more in that time, so I can promise at most eight queued completions under those assumptions. That is a conservative bound, with workers pulling from a common queue and negligible dispatch time. If tasks have only a measured percentile or there is a shared bottleneck, I cannot make the same promise. I would retain unfinished jobs durably and rehearse the slow case.”

**Example:** Four current tasks plus eight queued tasks and a two-second bound make three waves of four. A ninth queued task can require a fourth wave. This leaves one second for teardown under the stated assumptions.

**Deep dive / verification:** With `w` workers, uniform enforced bound `b > 0`, and worker time budget `T`, the conservative queued allowance for a fully busy pool is `w * max(0, floor(T / b) - 1)` under a work-conserving scheduler. If `T < b`, even the current wave is at risk. A timeout that merely stops the waiter does not enforce a worker-occupancy bound. Test the all-slow case, shared downstream stalls, and rejection before acquiring responsibility.

**Follow-ups:** Can I spend the final second continuing to admit jobs? That spends the teardown reserve and invalidates the calculation. Separately define the client-visible refusal, for example HTTP 503 for temporary unavailability.

**Primary reference:** [HTTP Semantics, 503](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.6.4). The capacity result follows from the stated worker model.

---

**11. Every worker recorded several idle observations. How do you find the shortest interval containing one observation from each worker?**

**Say aloud:** “I assume each worker provides a nonempty list of sorted integer ticks from the same coordinator clock. This finds a tight group of observations, which is useful for diagnosis. I would keep one current observation per worker, put them in a min heap, and track their maximum. The heap gives the smallest tick, so the current interval runs from that minimum to the maximum. To improve its left boundary, I advance the worker supplying the minimum and update the maximum. If that worker has no more observations, we cannot move past its last tick while still covering it. I save the shortest interval seen, using the earlier start on ties. Each observation enters the heap at most once.”

**Example:**

```text
Worker A: [2, 8], B: [4, 10], C: [7, 11].
Starting interval: [2, 7]. Shortest interval: [7, 10].
The latter includes C at 7, A at 8, and B at 10.
```

**Deep dive / verification:** For a given current minimum, the current heads are the earliest remaining choices for each worker. Replacing any non-minimum head cannot shrink that candidate. Advance a minimum and evaluate each new range before trying to advance again. Compare widths using a wide type for integer ticks. With K workers and N total observations, initialization and traversal take O(N log(K + 1)) time and use O(K) extra space. Return no interval for zero workers or a missing list. Verify against all combinations for small inputs, including duplicate ticks, equally short intervals, and integer extremes.

**Follow-ups:** Does a tight interval prove all workers were idle at the same instant? These are point observations. Simultaneous idleness needs an explicit interval or coordinated barrier with a suitable guarantee.

**Primary reference:** [Java 21 PriorityQueue head and operation costs](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/PriorityQueue.html).

---

**12. Two FIFO queues share one drain worker. Which prefixes finish the most jobs within a fixed budget?**

**Say aloud:** “FIFO means jobs must be taken in arrival order within each queue. I assume known nonnegative durations, one worker, and no switching cost. A feasible plan chooses a prefix from each queue. I compute cumulative durations, including zero for the empty prefix. For each feasible prefix of A, I find the longest prefix of B that fits in the remaining time. As the A prefix grows, its cost never falls, so the maximum B prefix can only stay in place or shrink. A single pointer scanning B backward covers all A candidates in linear time. I save the best pair of prefix lengths and define a stable rule for ties. This maximizes completed jobs when all jobs have equal value.”

**Example:**

```text
Queue A: [3, 2, 5] ms. Queue B: [2, 1, 4] ms. Budget: 6 ms.
Best: A first 1, B first 2. Total duration: 6 ms; jobs: 3.
```

**Deep dive / verification:** With prefix arrays PA and PB, start `j = B.length`. For each increasing `i` with `PA[i] <= budget`, decrease `j` while `PB[j] > budget - PA[i]`, then score `i + j`. Keep the earliest `i` on ties. Use checked or representable prefix sums and wide counts when needed. Total time and extra space are O(n + m). Verify with exhaustive prefix-pair enumeration, including empty queues, zero durations, ties and an exact budget boundary.

**Follow-ups:** What changes if each queue has its own dedicated worker? With no other shared bound, each queue independently takes its longest affordable prefix. Separate budgets can allow a larger combined count.

---

**Topic coverage:** S44-Q01 thread termination and visibility, Q02 delayed scheduler shutdown, Q03 cancellation and cleanup ownership, Q04 shared deadlines, Q05 admission tickets, Q06 JVM shutdown hooks, Q07 Spring lifecycle phases, Q08 persistence transaction completion, Q09 Kafka listener stop behavior, Q10 worker drain capacity, Q11 shortest interval across workers, and Q12 prefix-budget optimization. The catalog now spans 544 questions across 44 sets.

**Next set builds on:** Recovery when a process disappears before its orderly drain completes. Practice reconciling local and durable state, testing shutdown during a rolling release, and choosing recovery policies for work with different side effects.
