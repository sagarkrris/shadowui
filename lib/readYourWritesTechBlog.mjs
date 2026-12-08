const cosmos = 'https://learn.microsoft.com/en-us/azure/cosmos-db/consistency-levels#session-consistency';
const dynamo = 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html';
const monitors = 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html#jls-17.4.5';
const question = 'How would you make a profile read show at least the revision the user just saved?';

export const READ_YOUR_WRITES_BLOG = {
  id: 'java-read-your-writes',
  title: 'Read Your Writes with Version Floors in Java',
  category: 'Java distributed systems',
  javaRelease: 17,
  sourceUrl: cosmos,
  references: [
    ['Azure Cosmos DB session consistency and partition-bound tokens', cosmos],
    ['DynamoDB consistency options by read source', dynamo],
    ['Java 17 memory model and monitor synchronization', monitors],
  ],
  summary: 'Carry a saved revision across requests, reject stale profile reads, and bound fallback when a projection is behind.',
  lessons: [
    'Use a scoped lower bound from a confirmed write.',
    'Merge out-of-order outcomes without regressing a session.',
    'Keep read fallback within budget and publish versioned deletions.',
  ],
  sections: [
    { heading: 'The profile that appeared to revert', body: 'A merchant renames a storefront from Cedar to Cedar Studio. The write commits at revision 8, but a fast projection still serves revision 7. A projection is a copy shaped for reading that updates asynchronously. Read-your-writes means a later read in the same session observes that write or a later state. The session sends a version floor of 8, the minimum acceptable revision. A qualifying result can contain a later rename or a deletion.' },
    { heading: 'Define the comparison scope', body: 'Assume the authoritative store assigns positive, strictly increasing revisions to each profile lineage. A lineage is one tenant, one profile and one incarnation. Its identity is encoded by the server as an opaque scope key. Changes to a profile and its revision commit together. A recreate either keeps the old revision history or starts a distinct incarnation. The same numbers in two lineages are incomparable. The four examples compile together on Java 17 and model local decisions, with no HTTP client, database driver or background thread.' },
    { heading: 'Choose the right store and measure the cost', body: 'A real adapter needs a point-read source that can satisfy the floor. For example, DynamoDB supports strongly consistent reads on tables and local secondary indexes, with eventual reads on global secondary indexes. A table lookup can cover a known profile key. It cannot automatically reconstruct a whole index query. Cosmos DB session tokens illustrate scoped minimum version barriers. Let a database SDK manage its own tokens where possible and follow its documented scope. Monitor revision lag, fallback rate, fallback capacity rejections, deadline failures and unresolved writes by read path. Do not use profile IDs as metric labels.' },
  ],
  example: 'Write confirms revision 8 → replica returns 7 → try authoritative point read\nRevision 8 or later → return eligible state\nBudget exhausted or no qualifying evidence → temporary unavailability',
  interviewQuestions: [question],
  interviewQa: [{
    question,
    answer: 'I would have the write store commit the profile and its revision together. After a confirmed save at revision 8, I carry 8 as the minimum acceptable revision for that profile lineage. On a subsequent read, a projection at 7 is too old, while 8 or any later revision is eligible. I would try a qualifying point read from the authoritative store when the projection is behind and the request still has time and capacity. Otherwise I return a retryable unavailable result. The trade-off is extra write-store load during lag. I would keep the fallback bounded and test it by deliberately pausing projection updates. If concurrent completions can arrive out of order, I merge confirmed versions with max and check the latest floor before publishing a result. A lost write response leaves the floor unknown for that operation, so I look up the original operation receipt before claiming the save succeeded. Follow-up question — Does this cover a paginated search? A row version only proves the state of that row. Search can omit the row or return a page assembled from mixed versions. I would use a query-level progress or snapshot guarantee if search needs the same property.',
  }],
  practice: 'Trace a rename at revision 8 and a deletion at revision 9, with the two acknowledgements delivered in reverse order. List the responses that qualify before and after delivery.',
  capstone: {
    title: 'Capstone — Keep a storefront profile from reverting',
    scenario: 'Pause the projection after revision 7. Confirm a rename at 8, then deliver a delete at 9 before replaying the rename event.',
    steps: [
      'Attach the saved floor to the follow-up point read. Assert that version 7 and an unversioned miss both fail the promise.',
      'Exercise an available authoritative source, a saturated fallback, cancellation and a completion at the exact deadline. Verify what the caller sees and when the adapter releases capacity.',
      'Crash after commit but before the write response. Recover the same scoped operation receipt. Replay the delete and the older rename and assert that the projection still reports the deletion at 9.',
    ],
    outcome: 'A versioned read path whose successful responses can be justified from committed evidence.',
  },
};

export const READ_YOUR_WRITES_CHAPTERS = [
  {
    title: '1. Check the minimum acceptable revision',
    lesson: 'A version floor travels from the write response to a later point read. A candidate must belong to the same scope and meet or exceed the floor. The adapter authenticates and authorizes the caller on each request. If clients carry the floor, use a server-issued integrity-protected token with bounded lifetime, scoped to the authorized tenant, object and incarnation. Bind it to the session or principal as required by the product. A token only supplies freshness evidence. The server still checks access, including after a deletion or ownership change. If the token expires, recover its floor through authenticated session or receipt state, or ask the caller to reconcile. Silently dropping it would weaken the promise. Bypass shared caches for these responses unless the cache path checks authorization and freshness too.',
    diagram: 'Confirmed write at 8 → read asks for at least 8 → reject replica at 7',
    walkthrough: 'The Floor record requires a nonblank scope and a positive revision. Passing -1 as the observed revision means that a source missed without version evidence. A response at revision 9 is eligible even if its payload describes a deletion. The caller gets the revision and the payload from the same store snapshot.',
    whenToUse: 'Use a floor for follow-up point reads when a session needs to see the effect of a confirmed write and the read source exposes comparable revisions.',
    avoid: 'Avoid comparing wall-clock timestamps or ordering opaque database tokens yourself. Avoid using a single row revision as proof that an entire query has caught up.',
    example: `record ProfileFloor(String scope, long revision) {
  ProfileFloor {
    if (scope == null || scope.isBlank() || revision < 1) {
      throw new IllegalArgumentException("Scope and positive floor required");
    }
  }

  boolean admits(String observedScope, long observedRevision) {
    if (observedScope == null || observedScope.isBlank()
        || (observedRevision < 1 && observedRevision != -1)) {
      throw new IllegalArgumentException("Invalid observation");
    }
    return scope.equals(observedScope) && observedRevision >= revision;
  }
}`,
    authoredPractice: true,
    exercise: 'Classify revisions 7, 8 and 9, an unversioned miss, and revision 100 from a different lineage against floor 8.',
    quiz: 'Does a qualifying result have to show exactly the name that was saved?',
    answer: 'Any qualifying revision can be newer than the save. Revision 9 can show a second rename or a versioned deletion. The user avoids reading state older than the save.',
  },
  {
    title: '2. Keep the session floor from moving backwards',
    lesson: 'Two tabs can receive write receipts in reverse order. Merge confirmed revisions by taking the maximum within each session and scope. Recheck the current floor at response acceptance because it may advance after the read was sent. Advancing it on accepted reads also gives monotonic reads at this decision point. Deliveries can still be reordered after acceptance. A UI that applies asynchronous responses should also reject old revisions at render time and discard callbacks from a superseded login or view. In this example, one object owns one session and profile scope. Retiring it invalidates unresolved callbacks. A replacement gets a fresh object and the verified floor for its own session. Call accept for both a confirmed receipt and a candidate read. Publication must still respect the active view at delivery.',
    diagram: 'Receipt 9 → receipt 8 → floor stays 9 → reject late read at 8',
    walkthrough: 'A save at 9 is observed first. A duplicate receipt at 9 and a delayed receipt at 8 leave 9 in place. If a write response was lost, look up its original operation ID and request identity in an authoritative receipt log. Write the receipt and profile revision atomically. Until the outcome is known, keep that operation pending and avoid promising read-your-writes for it. An absent receipt is inconclusive while the attempt can still commit or if retention expired. Retry a write only under its original idempotency contract.',
    whenToUse: 'Use atomic floor merges when the same session can have concurrent saves or reads.',
    avoid: 'Avoid keeping the only copy of the floor in one stateless service replica. Persist it across hops with a verified token or merge it in a shared session store. Avoid treating a timeout as a confirmed rollback.',
    example: `final class ProfileReadSession {
  enum Observation { ACCEPTED, INELIGIBLE, RETIRED }

  private ProfileFloor floor;
  private boolean active = true;

  ProfileReadSession(ProfileFloor floor) {
    this.floor = java.util.Objects.requireNonNull(floor);
  }

  synchronized Observation accept(String scope, long revision) {
    if (!active) return Observation.RETIRED;
    if (!floor.admits(scope, revision)) return Observation.INELIGIBLE;
    if (revision > floor.revision()) floor = new ProfileFloor(scope, revision);
    return Observation.ACCEPTED;
  }

  synchronized void retire() {
    active = false;
  }
}`,
    authoredPractice: true,
    exercise: 'Replay confirmed receipts and read responses at 9, 8 and 10. Reset the view between 9 and 10 and explain which object owns the late callback.',
    quiz: 'Why check a read against the current floor instead of only the version sent with the request?',
    answer: 'A concurrent save or a newer accepted read can advance the session while the request is in flight. The read can satisfy the original request and still regress the session if presented after that advance.',
  },
  {
    title: '3. Spend one deadline on the entire read',
    lesson: 'The adapter first tries the projection and may do one authoritative read under the same deadline. It reserves fallback capacity before dispatch. If no source can qualify within the deadline, return a temporary unavailable response and retain the floor for a read retry. A cancelled request stops publishing results. A successful decision hands a candidate to the adapter. Before sending it, the adapter still checks the request and transport budget, and the client checks the active view and floor before rendering. The client that owns a response body or database statement closes it when the operation finishes, including on error or cancellation. Release fallback capacity when the attempt actually exits and cleans up. A local cancel or timeout does not prove that remote work stopped.',
    diagram: 'Projection fails the floor → budget and capacity available → try authority once',
    walkthrough: 'A single request coordinator owns the state machine. It serializes events, samples elapsed time from a monotonic clock at each decision, and calls expire when the scheduled deadline fires. When expire returns true, answer unavailable. Act on reply’s returned action exactly once. The capacity callback is a nonblocking try-acquire called only when a projection result is ineligible. Pass elapsed units consistently and include time spent waiting in queues. On projection completion at tick 29 with a deadline of 30 and reserved capacity, the coordinator may issue one fallback with at most one tick left. At tick 30, even a qualifying reply is too late. Before dispatch, the adapter rechecks the remaining budget and active request. If either has ended, release the unused reservation. Otherwise transfer it to the transport owner and configure the timeout. If dispatch fails before transfer, the coordinator also releases the reservation. This model uses the unversioned miss sentinel for a retryable source failure. Reject authorization and malformed-response failures explicitly at the adapter boundary without falling back. Late and duplicate callbacks are ignored once their source stage ends.',
    whenToUse: 'Use a bounded fallback when a sufficiently fresh point read is available and the write store has capacity reserved for it.',
    avoid: 'Avoid automatic fallback for every exploratory read or an unbounded retry loop during replica lag. Return explicit unavailability when fallback is saturated.',
    example: `import java.util.function.BooleanSupplier;

final class ProfileReadAttempt {
  enum Stage { PROJECTION, AUTHORITY, READY, UNAVAILABLE, CANCELLED }
  enum Action { IGNORE, PUBLISH, READ_AUTHORITY, FAIL }

  private final ProfileReadSession session;
  private final long budget;
  private final BooleanSupplier tryReserveFallback;
  private Stage stage = Stage.PROJECTION;

  ProfileReadAttempt(ProfileReadSession session, long budget, BooleanSupplier tryReserveFallback) {
    this.session = java.util.Objects.requireNonNull(session);
    if (budget <= 0) throw new IllegalArgumentException("Positive budget required");
    this.budget = budget;
    this.tryReserveFallback = java.util.Objects.requireNonNull(tryReserveFallback);
  }

  Stage stage() { return stage; }

  Action reply(Stage source, String scope, long revision, long elapsed) {
    if (!pending() || stage != source) return Action.IGNORE;
    if (expire(elapsed)) return Action.FAIL;
    var observation = session.accept(scope, revision);
    if (observation == ProfileReadSession.Observation.ACCEPTED) {
      stage = Stage.READY;
      return Action.PUBLISH;
    }
    if (observation == ProfileReadSession.Observation.RETIRED) {
      stage = Stage.CANCELLED;
      return Action.IGNORE;
    }
    if (stage == Stage.PROJECTION && tryReserveFallback.getAsBoolean()) {
      stage = Stage.AUTHORITY;
      return Action.READ_AUTHORITY;
    }
    stage = Stage.UNAVAILABLE;
    return Action.FAIL;
  }

  boolean expire(long elapsed) {
    if (elapsed < 0) throw new IllegalArgumentException("Negative elapsed time");
    if (!pending() || elapsed < budget) return false;
    stage = Stage.UNAVAILABLE;
    return true;
  }

  void cancel() {
    if (pending()) stage = Stage.CANCELLED;
  }

  private boolean pending() {
    return stage == Stage.PROJECTION || stage == Stage.AUTHORITY;
  }
}`,
    authoredPractice: true,
    exercise: 'Trace a projection miss, a duplicate projection callback, a cancel, and a qualifying authority completion. List the permit owner before and after the authority transport actually exits.',
    quiz: 'When may the coordinator spend another full read budget?',
    answer: 'A distinct caller retry can have a new request budget and send the same floor. Within a single request, the projection, queueing and fallback spend the original budget together.',
  },
  {
    title: '4. Preserve deletion evidence during replay',
    lesson: 'A bare miss could mean missing replication, filtering or deletion. A tombstone is a retained record of a deletion with its own revision. Store it under the same lineage so a deletion at revision 9 can qualify for a request with floor 8. Write the revision and payload atomically when applying a projection update. Treat equal revisions with identical snapshots as duplicates. A different payload at the same revision signals broken producer or storage invariants. This approach assumes full snapshots, so a later revision can supersede intermediate ones. With deltas, require an ordered contiguous history or reload a full snapshot.',
    diagram: 'Apply tombstone 9 → replay rename 8 → keep deletion at 9',
    walkthrough: 'The synchronized single-profile cell models one database-side conditional update. Optional.empty() represents a known deletion. Replaying snapshot 8 after tombstone 9 leaves the tombstone visible. Retention must cover all supported session floors and replay horizons, or another durable record must preserve the deletion and revision fence. Never recycle an incarnation into the old ordering space. After cleanup, consult durable evidence or return unavailability for a floor that cannot be verified.',
    whenToUse: 'Use versioned tombstones when deletions must count as fresh observations and an older update can replay.',
    avoid: 'Avoid deleting revision evidence as soon as you apply a delete. A delayed upsert could resurrect the row, and readers would lose the distinction between deletion and lag.',
    example: `import java.util.Optional;

final class ProfileProjection {
  record Snapshot(ProfileFloor version, Optional<String> displayName) {
    Snapshot {
      if (version == null || displayName == null || displayName.filter(String::isBlank).isPresent()) {
        throw new IllegalArgumentException("Invalid profile snapshot");
      }
    }
  }

  private Snapshot current;

  ProfileProjection(Snapshot initial) {
    current = java.util.Objects.requireNonNull(initial);
  }

  synchronized boolean apply(Snapshot next) {
    if (next == null || !current.version().scope().equals(next.version().scope())) {
      throw new IllegalArgumentException("Unexpected profile scope");
    }
    if (next.version().revision() == current.version().revision() && !next.equals(current)) {
      throw new IllegalStateException("Conflicting snapshots at the same revision");
    }
    if (next.version().revision() <= current.version().revision()) return false;
    current = next;
    return true;
  }

  synchronized Snapshot read() {
    return current;
  }
}`,
    authoredPractice: true,
    exercise: 'Apply versions 8, 9 (delete), 8 again and 9 again to a version 7 snapshot. Then try an incompatible payload at 9 and a revision from a different incarnation.',
    quiz: 'Should every empty result become a successful response at floor 8?',
    answer: 'An unversioned miss cannot prove that the source has reached revision 8. A retained deletion at revision 9 can prove absence for that lineage, subject to current authorization.',
  },
];
