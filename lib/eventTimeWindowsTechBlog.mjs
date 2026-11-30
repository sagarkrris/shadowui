const flink = 'https://nightlies.apache.org/flink/flink-docs-release-2.3/docs';
const questions = [
  'How would you close event-time windows across partitions that progress at different speeds?',
  'What should happen if a worker loses the acknowledgement for a final window count?',
];

export const EVENT_TIME_WINDOWS_BLOG = {
  id: 'java-event-time-windows',
  title: 'Java Event-Time Windows and Watermarks',
  category: 'Java distributed systems',
  javaRelease: 17,
  sourceUrl: flink + '/dev/datastream/event-time/generating_watermarks/',
  references: [
    ['Apache Flink 2.3 watermark generation, idleness and alignment', flink + '/dev/datastream/event-time/generating_watermarks/'],
    ['Apache Flink 2.3 window lifecycle and late data', flink + '/dev/datastream/operators/windows/'],
    ['Apache Flink 2.3 state, checkpointing and sink guarantees', flink + '/concepts/stateful-stream-processing/'],
    ['Java 17 checked arithmetic', 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Math.html'],
  ],
  summary: 'Count events by when they occurred. Combine progress across partitions, bound how long state lives, and make final counts safe to replay.',
  lessons: [
    'Assign independently arriving records to fixed, half-open event-time windows.',
    'Close windows with a monotonic watermark and an explicit late-data policy.',
    'Bound aggregation state and recover one final result without double counting.',
  ],
  sections: [
    { heading: 'The running example', body: 'Two parcel scanners feed separate partitions of a replayable log. The dashboard counts scans in ten-second buckets by when the scanner recorded them. Assume millisecond timestamps from a common epoch, stable event IDs within each bucket, and coordinated validation of device clocks. The walkthrough uses small relative offsets from an aligned epoch for readability.' },
    { heading: 'Three clocks and two delays', body: 'Event time is when the scan happened. Ingestion time is when the system first received it. Processing time is when a worker handles it. A watermark estimates event-time progress. A source can subtract an out-of-order allowance from its largest validated timestamp before announcing progress. A separate grace period downstream keeps a window open longer. Our model uses an exclusive frontier: records strictly below it are behind it. It emits a single operationally final count at window end plus grace. Flink supports early and late firings, with its own discrete timestamp convention and trigger rules.' },
    { heading: 'Executable scope', body: 'Five Java 17 examples model one reducer and one output key in memory. The reducer emits final counts only for nonempty windows. It has no broker client, clock, scheduler, checkpoint store or external sink. Production integration and failure-injection exercises are design work.' },
  ],
  example: 'Window [0, 10,000) ms, grace 2,000 ms\nPartition progress 15,000 and 11,000 → frontier 11,000 → still open\nSlower partition reaches 12,000 → frontier 12,000 → emit once',
  interviewQuestions: questions,
  interviewQa: [
    { question: questions[0], answer: 'I would group by event time, when the scan happened, and use a watermark as an estimate of input progress. With a fixed set of partitions, each announces its progress and the reducer takes the minimum among active partitions. If our 10-second buckets have two seconds of grace, [0, 10 seconds) stays open when the partition frontiers are 15 and 11 seconds. It closes when the slow side reaches 12 seconds. That protects slow input at the cost of extra latency and state. I would measure output delay, partition skew, state size and late arrivals before enabling idle exclusion. Idle exclusion can help a quiet source, but a resumed partition may produce scans for closed windows. I would replay a trace that idles and resumes a partition and assert both the final count and the late-data stream. Follow-up question — What if every partition is idle? Hold the last watermark. A quiet input produces no new evidence of event-time progress. For bounded input, a source can explicitly signal completion after draining.' },
    { question: questions[1], answer: 'I would treat the timeout as ambiguous because the sink may already have made the result durable. I would retry the same final value under a stable key that identifies the stream, group, window and aggregation version. For example, if the north hub count for [0, 10 seconds) is 42, a repeat of 42 should confirm the original result without adding another 42. A different value under the same key means the recomputation or contract diverged and needs investigation. I would persist a checkpoint containing input positions and aggregation state and coordinate it with a transactional sink or a durable, idempotent result store. This adds storage and replay constraints. I would kill the worker after the sink commit and before acknowledgement, then assert there is still one authoritative value after recovery. Follow-up question — Can a replacement worker clear the deduplication state? It should retain final keys across ownership changes and enforce the new ownership epoch in the same storage operation that commits each result.' },
  ],
  practice: 'Design the dashboard’s consistency promise. Choose event-time bucket width and grace, define how a delayed scan is recovered, and show how restarting from a checkpoint affects the visible count.',
  capstone: {
    title: 'Capstone — Publish parcel counts through skew and restarts',
    scenario: 'A scanner reconnects after the dashboard has published a bucket. During recovery the reducer loses the sink acknowledgement for another bucket.',
    steps: [
      'Replay duplicate, out-of-order and exact-boundary scans across two partitions. Record the minimum frontier, the final counts and late-data output.',
      'Choose idle detection and an action for a resumed partition behind the frontier. Set state limits and define how source admission responds when a limit is reached.',
      'Specify the checkpoint contents, the durable output identity and the ownership check. Inject crashes before and after sink commit and verify the final row and late-data record independently.',
    ],
    outcome: 'A verifiable final-count contract with a bounded waiting policy and a recovery path for late events and ambiguous writes.',
  },
};

export const EVENT_TIME_WINDOWS_CHAPTERS = [
  {
    title: '1. Assign scans to half-open event-time windows',
    lesson: 'A tumbling window is a fixed bucket that never overlaps its neighbors. For width 10,000 ms, a scan at 9,999 belongs to [0, 10,000) and a scan at 10,000 belongs to [10,000, 20,000). Keep epoch arithmetic in the same units throughout the pipeline. Validate implausible future timestamps before they influence progress. Treat calendar windows such as a local business day as a separate time-zone-aware policy.',
    diagram: 'Event time → inclusive start, exclusive end → stable window key',
    walkthrough: 'The remainder gives the offset from the start for this nonnegative timestamp domain. Adding the width to the aligned start uses checked arithmetic so an end beyond the signed long range is rejected.',
    whenToUse: 'Use fixed event-time buckets for aggregates that should retain their meaning when a backlog is replayed faster than it originally arrived.',
    avoid: 'Avoid epoch-aligned durations for local calendar reports or inactivity-based sessions.',
    example: `final class ScanWindow {
  static long endExclusive(long eventMillis, long widthMillis) {
    if (eventMillis < 0 || widthMillis <= 0) {
      throw new IllegalArgumentException("Invalid timestamp or window width");
    }
    long start = eventMillis - eventMillis % widthMillis;
    return Math.addExact(start, widthMillis);
  }
}`,
    authoredPractice: true,
    exercise: 'Compute the bucket ends for 0, 9,999 and 10,000 ms. Then put two records with identical event times on opposite sides of a processing-time boundary and compare the groupings.',
    quiz: 'Which bucket owns a scan at exactly 10,000 ms?',
    answer: 'The bucket [10,000, 20,000) owns it because the end of [0, 10,000) is exclusive. Both an immediate delivery and a replay later in the day use that same bucket.',
  },
  {
    title: '2. Combine partition progress without moving backward',
    lesson: 'The reducer uses the smallest active partition frontier. The Java model assumes fixed membership and one operator loop. The sentinel −1 means progress is unknown: an unannounced active partition blocks progress until it reports or is marked idle. Advance only from validated input or a source-defined progress signal, ordered behind the applicable records in that partition. In a reassignment, fence progress and idle signals from the previous source owner too. Idleness is an explicit liveness decision, typically made from processing-time inactivity. Exclude idle partitions and hold the last aggregate frontier when all are idle. A resumed partition whose frontier trails the global value blocks further advancement until it catches up or idles again.',
    diagram: 'Ordered partition frontiers → minimum across active inputs → monotonic reducer frontier',
    walkthrough: 'A and B begin active. Announce A=15,000, then B=11,000, yielding 11,000. Mark B idle and the output becomes 15,000. Resume B at 11,000 and advance A to 20,000. The output holds at 15,000 until B catches up. Report any older scans according to the current window policy.',
    whenToUse: 'Combine partition frontiers when windows aggregate records from multiple independent inputs.',
    avoid: 'Avoid aggressive idle timeouts where delayed sources must contribute to every final result. Consider stronger source progress evidence or a longer wait.',
    example: `import java.util.Arrays;

final class ScanFrontier {
  private final long[] reported;
  private final boolean[] idle;
  private long frontier = -1;

  ScanFrontier(int partitions) {
    if (partitions <= 0) throw new IllegalArgumentException("No partitions");
    reported = new long[partitions];
    Arrays.fill(reported, -1);
    idle = new boolean[partitions];
  }

  long update(int partition, long value, boolean isIdle) {
    if (partition < 0 || partition >= reported.length || value < -1
        || value < reported[partition]) {
      throw new IllegalArgumentException("Invalid partition progress");
    }
    reported[partition] = value;
    idle[partition] = isIdle;
    long minimum = Long.MAX_VALUE;
    boolean anyActive = false;
    for (int i = 0; i < reported.length; i++) {
      if (!idle[i]) {
        minimum = Math.min(minimum, reported[i]);
        anyActive = true;
      }
    }
    if (anyActive) frontier = Math.max(frontier, minimum);
    return frontier;
  }
}`,
    authoredPractice: true,
    exercise: 'Replay the walkthrough in a single operator loop. Add an out-of-range partition and a regressing report. Then model all partitions becoming idle and compare the frontier before and after.',
    quiz: 'Why does the reducer use the minimum of active input frontiers?',
    answer: 'The fastest partition can be far ahead while an active slow partition still has records for an older bucket. The minimum waits for the slow input. A visible skew metric helps identify the bottleneck before changing the idle policy.',
  },
  {
    title: '3. Define the exact late-data cutoff',
    lesson: 'The final-only policy accepts a record as long as the frontier is below its window end plus grace. Being behind the frontier and being too late for a window are distinct. Final means the online reducer will no longer reopen the bucket. Send too-late data to a recorded side stream if the business needs investigation or correction. Treat a correction as a separate versioned workflow. A product that needs earlier provisional results can publish updates keyed by the bucket and retain state through its correction horizon.',
    diagram: 'Frontier < end + grace → accept into open bucket\nFrontier ≥ end + grace → finalize or route a new arrival to late data',
    walkthrough: 'A scan at 8,000 ms can still update [0, 10,000) at frontier 11,999 with grace 2,000. At frontier 12,000 the same arrival is too late. A scan exactly at 10,000 instead belongs to the next bucket, which closes at 22,000.',
    whenToUse: 'Wait through a grace interval when consumers prefer one result and can afford later publication.',
    avoid: 'Avoid treating grace as a wall-clock timeout or as a guarantee that every real-world scan arrived. Use a separate completion signal where omission is unacceptable.',
    example: `final class ScanCutoff {
  static long closeAt(long endExclusive, long graceMillis) {
    if (endExclusive <= 0 || graceMillis < 0) {
      throw new IllegalArgumentException("Invalid window cutoff");
    }
    return Math.addExact(endExclusive, graceMillis);
  }

  static boolean isClosed(long frontier, long endExclusive, long graceMillis) {
    if (frontier < -1) throw new IllegalArgumentException("Invalid frontier");
    return frontier >= closeAt(endExclusive, graceMillis);
  }
}`,
    authoredPractice: true,
    exercise: 'Test one millisecond before, exactly at and one millisecond after the cutoff. Simulate no watermark movement for a minute and explain why the bucket remains open. In a production trace, measure watermark lag, skew, open windows and late-data volume separately.',
    quiz: 'Why can a scan behind the frontier still count?',
    answer: 'This policy tests whether its bucket has reached the end plus grace. An older scan can still belong to an open bucket. Once the frontier reaches the cutoff, route that arrival to late-data handling and preserve the final count.',
  },
  {
    title: '4. Bound state and serialize acceptance with finalization',
    lesson: 'Use one owner for each aggregate. A single operator loop can serialize record and watermark messages. The local example uses synchronized methods to make the same ordering explicit when two callers race. It bounds the number of open windows and IDs per window, checks duplicates before capacity, and drains finalized windows in ascending order. IDs are stable within a bucket and a retry preserves the original timestamp and identity. The sink is outside the lock. A capacity result means this record was not accepted. The caller must retain or durably divert it and preserve source ordering so a later frontier cannot overtake retained input. State saturation needs bounded backpressure or a durable spill path that can still make progress.',
    diagram: 'Record or frontier → one serialized state owner → immutable final results',
    walkthrough: 'Record scan A twice in [0, 10,000), then advance to 12,000. The result is count 1. An identical frontier emits nothing further. If a scan races the cutoff, either it is included before finalization or it receives TOO_LATE afterward.',
    whenToUse: 'Use per-window ID retention when duplicate delivery is expected and the open-window size can be bounded.',
    avoid: 'Avoid a per-event in-memory set for high-cardinality streams without an explicit capacity and recovery policy. Fixed grace alone places no upper bound on state when progress stalls.',
    example: `import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.NavigableMap;
import java.util.Set;
import java.util.TreeMap;

final class ScanCounter {
  enum Admission { COUNTED, DUPLICATE, TOO_LATE, CAPACITY }
  record Count(long endExclusive, int total) {}

  private final long width, grace;
  private final int maxWindows, maxIds;
  private final NavigableMap<Long, Set<String>> open = new TreeMap<>();
  private long frontier = -1;

  ScanCounter(long width, long grace, int maxWindows, int maxIds) {
    if (width <= 0 || grace < 0 || maxWindows <= 0 || maxIds <= 0) {
      throw new IllegalArgumentException("Invalid window settings");
    }
    this.width = width;
    this.grace = grace;
    this.maxWindows = maxWindows;
    this.maxIds = maxIds;
  }

  synchronized Admission accept(String id, long eventMillis) {
    if (id == null || id.isBlank() || id.length() > 128) {
      throw new IllegalArgumentException("Invalid scan ID");
    }
    long end = ScanWindow.endExclusive(eventMillis, width);
    if (ScanCutoff.isClosed(frontier, end, grace)) return Admission.TOO_LATE;
    Set<String> ids = open.get(end);
    if (ids == null) {
      if (open.size() == maxWindows) return Admission.CAPACITY;
      ids = new HashSet<>();
      open.put(end, ids);
    }
    if (ids.contains(id)) return Admission.DUPLICATE;
    if (ids.size() == maxIds) return Admission.CAPACITY;
    ids.add(id);
    return Admission.COUNTED;
  }

  synchronized List<Count> advance(long nextFrontier) {
    if (nextFrontier < frontier) throw new IllegalArgumentException("Regressing frontier");
    frontier = nextFrontier;
    List<Count> ready = new ArrayList<>();
    while (!open.isEmpty() && ScanCutoff.isClosed(frontier, open.firstKey(), grace)) {
      var closed = open.pollFirstEntry();
      ready.add(new Count(closed.getKey(), closed.getValue().size()));
    }
    return List.copyOf(ready);
  }
}`,
    authoredPractice: true,
    exercise: 'Race one admission against one close, then race two closes. Assert that an accepted scan appears exactly once and a too-late scan leaves the result untouched. With a full ID set, confirm a duplicate still reports DUPLICATE.',
    quiz: 'Can the caller acknowledge a record when accept returns CAPACITY?',
    answer: 'Only if it has already given the record a durable disposition that the contract permits. The counter did not retain it. A retry or spill must preserve identity and ordering relative to progress, or the original open window can close while the record waits.',
  },
  {
    title: '5. Recover final output without adding it twice',
    lesson: 'The Java slot below represents one durable result key in a real system. Give that key the stream, aggregate group, window and aggregation version. Store the whole count under it, never an additive increment for each delivery. A repeated write with the same count confirms the result. A conflicting count is evidence of divergence. Check the owner epoch in the same atomic operation that writes the result. Ownership changes do not erase a committed value. To survive a crash after removing open state, checkpoint source positions, watermarks, pending outputs and aggregate state consistently, or use a stream processor with coordinated checkpoints and a transactional sink. If replay can change idleness decisions or event order relative to progress, retain the exact pending output durably or ensure equivalent replay. Retain output identities through the longest supported recovery horizon.',
    diagram: 'Stable result key + current owner epoch → atomic write → stored, confirmed, conflict or stale owner',
    walkthrough: 'Epoch 1 stores count 42 and loses the response. Epoch 2 takes over and confirms 42 under the same key. A delayed epoch-1 write is stale and a proposed count 43 from epoch 2 conflicts. A timeout or cancellation after sending could mean the sink committed. Keep the identity and obtain authoritative evidence before claiming the result failed.',
    whenToUse: 'Use an idempotent final-result store when replay can reproduce the same aggregate or exact pending output and the result key can be retained.',
    avoid: 'Avoid issuing append-only additive effects under a final-only contract without coordinated commit or durable deduplication. Never let a restarted worker reset its ownership epoch or output identity.',
    example: `final class FinalScanCount {
  enum Write { STORED, CONFIRMED, CONFLICT, STALE_OWNER }
  private long epoch;
  private Integer count;

  synchronized boolean takeOver(long nextEpoch) {
    if (nextEpoch <= epoch) return false;
    epoch = nextEpoch;
    return true;
  }

  synchronized Write write(long ownerEpoch, int total) {
    if (ownerEpoch <= 0 || total <= 0) {
      throw new IllegalArgumentException("Invalid final result");
    }
    if (epoch != ownerEpoch) return Write.STALE_OWNER;
    if (count == null) {
      count = total;
      return Write.STORED;
    }
    return count == total ? Write.CONFIRMED : Write.CONFLICT;
  }
}`,
    authoredPractice: true,
    exercise: 'Kill a worker after sink commit but before it observes success. Restore from a checkpoint and inspect the existing value, duplicate outcome and old owner rejection. In production, the operator or framework should own and close its consumers and sink clients. Stop admissions during shutdown and reconcile any dispatched write whose outcome is unknown.',
    quiz: 'What does replaying a final result prove after a lost acknowledgement?',
    answer: 'A confirmed identical value under an authenticated stable key establishes the authoritative result, including when a previous request stored it. A conflict or absent evidence needs investigation. A timeout by itself cannot distinguish a committed write from a failed one.',
  },
];
