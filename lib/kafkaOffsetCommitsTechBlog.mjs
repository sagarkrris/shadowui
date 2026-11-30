const consumerApi = 'https://kafka.apache.org/44/javadoc/org/apache/kafka/clients/consumer/';
const question = 'How would you safely commit Kafka offsets when workers finish records out of order?';

export const KAFKA_OFFSET_COMMITS_BLOG = {
  id: 'java-kafka-offset-commits',
  title: 'Kafka Offset Commits in Java',
  category: 'Java distributed systems',
  javaRelease: 17,
  sourceUrl: consumerApi + 'KafkaConsumer.html',
  references: [
    ['Apache Kafka 4.4 consumer positions, manual commits and threading', consumerApi + 'KafkaConsumer.html'],
    ['Apache Kafka 4.4 revocation, loss and assignment callbacks', consumerApi + 'ConsumerRebalanceListener.html'],
    ['Apache Kafka 4.4 delivery semantics and transactions', 'https://kafka.apache.org/44/design/design/#message-delivery-semantics'],
  ],
  summary: 'Commit only the durably processed prefix. Handle sparse offsets, out-of-order completions, partition reassignment and replay without skipping work.',
  lessons: [
    'Read a commit as a restart position for one partition.',
    'Bound unfinished deliveries and reject completions from stale assignments.',
    'Recover from lost commit responses with replay-safe effects.',
  ],
  sections: [
    { heading: 'One partition, three scans', body: 'A parcel audit consumer reads offsets 40, 44 and 47 from one partition. A partition is an ordered log shard. An offset identifies a position inside it. The consumer fetch position advances when poll returns records, while the group’s committed position controls where a replacement consumer normally resumes. A worker completes a scan only after its audit row is durable. Assume the audit rows are independent, so the order of database writes does not matter.' },
    { heading: 'Executable scope', body: 'The four examples compile with Java 17 and run together. They model a single poll-thread-owned partition tracker and an in-memory stand-in for an audit table. Kafka 4.4 is the integration reference. An adapter must carry Kafka’s offset metadata, enforce assignment and budget rules, and handle storage failures. The examples open no network connections and start no threads.' },
    { heading: 'Production objectives', body: 'Measure the age of the first unfinished record in each partition, the number of tracked records and bytes, commit latency and failures, stale completion count, and duplicate audit writes. A hot partition with a blocked head can consume capacity even when the workers are mostly idle. Use partition lag with these metrics so a small queue does not hide a stuck record.' },
  ],
  example: 'Delivered [40, 44, 47], next position 50\n44 and 47 are durable → safe restart is 40\n40 becomes durable → safe restart is 50',
  interviewQuestions: [question],
  interviewQa: [{
    question,
    answer: 'I would treat the offset as a bookmark for each partition. Polling can move the fetch bookmark before work is durable, so I would disable automatic commits, register each delivered record in partition order, and let workers report completed effects to one poll thread. The poll thread finds the longest durable prefix, meaning all delivered records from the start up to the first unfinished one. If 40, 44 and 47 were delivered and only the last two succeeded, I can resume at 40. Once 40 succeeds, I use the saved next position, such as 50, with its leader epoch metadata. Parallelism improves throughput for independent effects, but a stalled head retains later completions and may cause them to replay. I bound the work, pause saturated partitions and keep polling. I reject results tagged with a retired assignment and make the sink idempotent. I would kill the consumer after a database commit and before the offset commit, then check that every audit row exists once after replay. Follow-up question — Does this preserve the order of updates in the sink? Only the bookmark advances in delivery order. For business effects that must happen in order, I would serialize those effects within the required ordering scope.',
  }],
  practice: 'Trace a crash after the last worker finishes and before the offset commit returns. Record which scan IDs the replacement may replay and what durable evidence resolves each one.',
  capstone: {
    title: 'Capstone — Restart a parcel audit consumer mid-batch',
    scenario: 'Offset 40 is slow. Two later audit writes succeed. During a group rebalance, the first worker reports success and the commit response is lost.',
    steps: [
      'Record delivered offsets, durable effects, sent positions and confirmed positions separately. Inject completion orders 47–44–40 and 40–47–44.',
      'Kill the consumer before and after the audit transaction, then rebalance while an old worker is still active. Assert that retired results cannot advance the new assignment and that each audit row remains unique.',
      'Set global byte and task limits, a bounded commit timeout and a poison-record policy. Verify pause and resume behavior, replay volume and the age of the first unfinished record.',
    ],
    outcome: 'An offset policy that can explain every commit and every repeated delivery from durable evidence.',
  },
};

export const KAFKA_OFFSET_COMMITS_CHAPTERS = [
  {
    title: '1. Find the safe restart position',
    lesson: 'Commit the position where reading can safely resume. In a poll batch, that is the offset of the first delivered record whose effect is unfinished. If the entire batch is durable, use the saved next offset for the partition from ConsumerRecords.nextOffsets(). Offsets may be sparse because of features such as compaction or transaction filtering. Scan the delivered records in order and preserve Kafka’s associated leader epoch metadata in the real commit. This calculation assumes every delivered record from the current safe position onward is accounted for, including any returned batch still waiting for a worker.',
    diagram: 'Delivered [40, 44, 47] → durable flags [false, true, true] → safe restart at 40',
    walkthrough: 'With flags [true, false, true], offset 44 is the first unfinished delivery. Once all flags are true, return the supplied 50. For an empty input, pass the previously established safe position as the end. An empty poll alone supplies no processing evidence.',
    whenToUse: 'Compute a per-partition candidate when manually committing a batch whose completion order can differ from fetch order.',
    avoid: 'Avoid this parallel design when external effects must occur in delivery order. Process the ordered effects sequentially or use a framework that owns this lifecycle.',
    example: `final class OffsetPrefix {
  static long restartAt(long[] offsets, boolean[] durable, long batchEnd) {
    if (offsets == null || durable == null || offsets.length != durable.length
        || batchEnd < 0) {
      throw new IllegalArgumentException("Invalid batch");
    }
    long previous = -1;
    long restart = batchEnd;
    for (int i = 0; i < offsets.length; i++) {
      long offset = offsets[i];
      if (offset <= previous || offset >= batchEnd) {
        throw new IllegalArgumentException("Offsets must increase below the end");
      }
      if (!durable[i] && restart == batchEnd) restart = offset;
      previous = offset;
    }
    return restart;
  }
}`,
    authoredPractice: true,
    exercise: 'Compute the safe position for each prefix of the completion order 47, 40, 44. Compare it with a strategy that commits the highest completed offset plus one.',
    quiz: 'All three effects are durable. Why can the supplied next position be 50 when the last record was at 47?',
    answer: 'Returned offsets can have gaps. The adapter captured Kafka’s next position for this partition and batch. All returned effects before it are durable, so 50 is a valid resume position. The comparison is over delivered record order.',
  },
  {
    title: '2. Bound outstanding work and serialize completion',
    lesson: 'Give one poll thread ownership of the consumer and partition trackers. Workers send durable-success messages through a thread-safe queue. Register the whole returned batch before dispatch. In this one-batch design, pause that partition until the batch drains. Continue polling to maintain the group lifecycle. Reserve room for the worst allowed poll across unpaused partitions, including returned records awaiting dispatch and the completion queue. Bound bytes as well as task counts. Reserve for max.poll.records and a realistic record-size ceiling. Kafka can return an oversized first fetch batch to allow progress, and its client buffers fetched records separately from the application queue. A failed, rejected or cancelled task keeps its slot unresolved until retry succeeds or the application durably records an approved terminal disposition.',
    diagram: 'Poll owner registers batch → workers write effects → owner drains completions → prefix moves',
    walkthrough: 'The example copies a single nonempty, size-checked batch. Binary search matches each completion in O(log n). The head index advances across each completed slot once. If 47 reports twice, its second report changes nothing. When 40 reports, progression stops at 44 if 44 remains unfinished.',
    whenToUse: 'Track independent writes when a bounded worker pool helps meet throughput goals and replay is acceptable.',
    avoid: 'Avoid unbounded buffering behind a poison record. Apply a bounded retry policy and choose an explicit stop or durable handoff when the policy is exhausted.',
    example: `import java.util.Arrays;

final class OffsetBatch {
  private final long[] offsets;
  private final boolean[] durable;
  private final long batchEnd;
  private int head;

  OffsetBatch(long[] offsets, long batchEnd, int maxRecords) {
    if (offsets == null || offsets.length == 0 || offsets.length > maxRecords) {
      throw new IllegalArgumentException("Batch size outside capacity");
    }
    this.offsets = offsets.clone();
    durable = new boolean[offsets.length];
    OffsetPrefix.restartAt(this.offsets, durable, batchEnd);
    this.batchEnd = batchEnd;
  }

  boolean markDurable(long offset) {
    int index = Arrays.binarySearch(offsets, offset);
    if (index < 0 || durable[index]) return false;
    durable[index] = true;
    while (head < offsets.length && durable[head]) head++;
    return true;
  }

  boolean drained() {
    return head == offsets.length;
  }

  long restartAt() {
    return drained() ? batchEnd : offsets[head];
  }
}`,
    authoredPractice: true,
    exercise: 'Budget a 100-record poll across three partitions. Identify where you retain returned records when worker submissions are rejected, and what must remain reserved until cancellation has actually completed.',
    quiz: 'Can the poll thread release a cancelled worker’s capacity and mark its record durable immediately?',
    answer: 'A cancellation request asks the worker to stop. The worker or its owning executor releases capacity after actual cleanup. The record stays unfinished unless durable success or an approved durable disposition can be verified. A cancellation that races a storage commit can leave a real row for replay to discover.',
  },
  {
    title: '3. Retire stale partition ownership',
    lesson: 'Tag work with a fresh local assignment token when gaining a partition. Route success back to the poll thread and accept it only for the current token and registered record. On graceful revocation, stop admission for the revoked partitions and, within a bounded callback, optionally commit only their already verified prefixes while ownership still permits it. Override onPartitionsLost to retire state without a final commit. The default lost callback delegates to onPartitionsRevoked. Keep trackers for partitions retained through cooperative reassignment. Reset tokens and tracking for any intentional seek or reset that replaces the current delivery history. The local token fences completion handling in this process. Kafka group membership governs broker commits. External writes need their own deduplication or fencing.',
    diagram: 'Retire old assignment → install fresh token → discard delayed old completions',
    walkthrough: 'Assignment A owns offset 40 and starts a worker. It is retired and assignment B sees offset 40 again. A success carrying A cannot move B’s prefix, even if both assignments happen in the same process. This example tracks a single partition. Each batch installed under one token is assumed to come from an uninterrupted forward poll sequence with unique offsets.',
    whenToUse: 'Attach an ownership token when asynchronous work can survive loss and reacquisition of the same partition.',
    avoid: 'Avoid waiting indefinitely inside a rebalance callback or relying on a local token to prevent a remote write that was already dispatched.',
    example: `import java.util.OptionalLong;

final class OffsetAssignment {
  static final class Token {
    private Token() {}
  }

  private Token current;
  private OffsetBatch batch;

  Token assign() {
    if (current != null) throw new IllegalStateException("Retire first");
    current = new Token();
    return current;
  }

  void register(Token token, long[] offsets, long batchEnd, int maxRecords) {
    if (!owns(token) || (batch != null && !batch.drained())) {
      throw new IllegalStateException("Assignment cannot accept a batch");
    }
    OffsetBatch next = new OffsetBatch(offsets, batchEnd, maxRecords);
    if (batch != null && next.restartAt() < batch.restartAt()) {
      throw new IllegalArgumentException("Start is behind the previous batch end");
    }
    batch = next;
  }

  boolean complete(Token token, long offset) {
    return owns(token) && batch != null && batch.markDurable(offset);
  }

  OptionalLong restartAt(Token token) {
    return owns(token) && batch != null
        ? OptionalLong.of(batch.restartAt()) : OptionalLong.empty();
  }

  void retire(Token token) {
    if (owns(token)) {
      current = null;
      batch = null;
    }
  }

  private boolean owns(Token token) {
    return current != null && current == token;
  }
}`,
    authoredPractice: true,
    exercise: 'Trace revocation of partition A while B is retained, then reacquire A. Deliver messages for both old and new owners and list the commits the poll thread can still propose.',
    quiz: 'Why does a completion need an assignment token even if the offset is present in the new tracker?',
    answer: 'A reassigned partition may replay the same numeric offset. The token ties a report to the ownership interval that dispatched the work. The current tracker waits for its own result or for the replay worker to verify the durable row.',
  },
  {
    title: '4. Recover a commit timeout by making replay safe',
    lesson: 'A timeout can leave a commit outcome uncertain. Keep one commit owner and preserve the distinction between the latest safe candidate, the position requested and the latest observed successful commit. This design uses bounded synchronous commits with explicit per-partition positions. After a timeout, reassess current assignment and progress before retrying a still-valid current position. Account for possible replay whether or not the broker actually applied the timed-out request. Never deliberately resubmit an older candidate after advancing it. If a rebalance is in progress, poll to finish it and recompute both eligibility and positions. A commit rejected because the partition is no longer yours ends that ownership interval’s retry path. A replacement may start from a previous committed position and repeat database effects. Make each audit row the unique, durable effect. If the business effect updates other tables, write its idempotency marker and changes in the same transaction.',
    diagram: 'Durable audit row → commit request → response missing → possible replay → same audit row',
    walkthrough: 'The Java map models a unique immutable row keyed by ingestion stream identity, partition and offset. The real key must disambiguate cluster and topic incarnations. This assumes offsets are never reused within that identity. If log truncation or cross-cluster replication can break that assumption, use a stable event identity instead. A repeated matching row confirms the first result. A different payload for the same identity is an error that warrants investigation. The map is a test double with no retention or durability. A real database policy must retain identity evidence for the entire supported replay range.',
    whenToUse: 'Make replay safe for a database or service outside Kafka when its effect and the Kafka offset cannot commit atomically.',
    avoid: 'Avoid this local map as a production deduplication store. For a Kafka-to-Kafka pipeline, evaluate producer transactions that include consumed offsets, with downstream consumers configured to read committed records.',
    example: `import java.util.concurrent.ConcurrentHashMap;

final class ParcelAuditRows {
  record Delivery(String stream, int partition, long offset) {
    Delivery {
      if (stream == null || stream.isBlank() || partition < 0 || offset < 0) {
        throw new IllegalArgumentException("Invalid delivery identity");
      }
    }
  }

  private final ConcurrentHashMap<Delivery, String> scans = new ConcurrentHashMap<>();

  boolean write(Delivery delivery, String scanId) {
    if (delivery == null || scanId == null || scanId.isBlank()) {
      throw new IllegalArgumentException("Delivery and scan ID are required");
    }
    String previous = scans.putIfAbsent(delivery, scanId);
    if (previous != null && !previous.equals(scanId)) {
      throw new IllegalStateException("Conflicting scan at the same delivery identity");
    }
    return previous == null;
  }
}`,
    authoredPractice: true,
    exercise: 'Inject a dropped response after the row insert and another after the offset commit. Explain what the new owner can observe in each case. Then specify when the poll loop closes the consumer and who shuts down its executor.',
    quiz: 'Why is it safe to report durable success after the replay sees an existing matching audit row?',
    answer: 'The row itself is the complete effect under this audit contract. The same identity and value prove that effect is already present. For shutdown, the poll owner stops admission, drains within a fixed budget and closes the consumer. A controller can use wakeup to interrupt its poll. The executor owner awaits or cancels remaining work. Any unresolved position can replay.',
  },
];
