const isolation = 'https://www.postgresql.org/docs/17/transaction-iso.html';
const locking = 'https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS';
const retry = 'https://www.postgresql.org/docs/17/mvcc-serialization-failure-handling.html';
const jdbc = 'https://docs.oracle.com/en/java/javase/17/docs/api/java.sql/java/sql/Connection.html';
const question = 'How do you preserve a rule that depends on two rows when requests update different rows?';

export const WRITE_SKEW_BLOG = {
  id: 'java-postgres-write-skew',
  title: 'Prevent Write Skew in PostgreSQL from Java',
  category: 'Java databases',
  javaRelease: 17,
  sourceUrl: isolation,
  references: [
    ['PostgreSQL 17 isolation levels and serialization anomalies', isolation],
    ['PostgreSQL 17 row locking and deadlocks', locking],
    ['PostgreSQL 17 serialization failure handling', retry],
    ['Java 17 JDBC connection and transaction ownership', jdbc],
  ],
  summary: 'Reproduce a broken roster invariant, protect it with a shared guard or Serializable transactions, and retry only when the outcome is known.',
  lessons: [
    'Recognize write skew even when each request updates a different row.',
    'Give every roster writer the same coordination boundary.',
    'Retry a complete transaction after a confirmed serialization failure.',
  ],
  sections: [
    { heading: 'Two approvals remove the last operator', body: 'A support team has two active operators, Ada and Ben. Each account lives in a separate row and each request can take its own operator offline. The team must always have at least one active operator. That rule is an invariant, meaning it must hold after every committed change. Both requests see two active operators and decide that one can leave. Both write a different row. If both commit, the team has no coverage. That pattern is called write skew.' },
    { heading: 'Choose where the invariant lives', body: 'A snapshot is a transaction’s view of data. PostgreSQL 17 Repeatable Read keeps the same snapshot for successive reads, alongside the transaction’s own writes. This still permits the roster schedule. A guard row gives writers a common row to lock before reading the roster. Serializable isolation instead monitors conflicting dependencies and can abort a transaction when a dangerous pattern develops. Every transaction that can change the invariant must follow the chosen protocol. The three runnable Java 17 examples model individual decisions in memory. The SQL verification exercise is for a disposable PostgreSQL 17 database.' },
    { heading: 'Make contention and uncertainty visible', body: 'Measure guard lock wait, transaction duration, SQLSTATE 40001 frequency, retry exhaustion, and commits with unknown outcomes. Correlate retries using a stable operation ID in logs. Keep team IDs out of metric labels. Important cost differences show up on hot teams. Guard rows queue work by team. Serializable execution can let requests overlap, at the cost of monitoring and potentially repeating work.' },
  ],
  example: 'Both snapshots show 2 active → each approves a different departure → both commit → 0 active\nCoordinate by team → one departure commits → the other sees 1 active → deny',
  interviewQuestions: [question],
  interviewQa: [{
    question,
    answer: 'I would pin down the rule and list every path that can change it. Suppose two operators are active and at least one must remain. Under PostgreSQL Repeatable Read, two transactions can each see two active operators, change a different row and both commit. Each made a valid decision against its snapshot, but the result cannot happen if the transactions ran one at a time. For a rule scoped to a known team, I might lock its permanent team row at Read Committed and then read and update the roster in the same transaction. That queues writers for a hot team. For a rule covering a more complex set of rows, I would consider Serializable for all participating transactions and retry the whole operation after a confirmed 40001, within the original budget. I would reproduce the two-snapshot schedule with two connections and verify the committed state, business outcomes and attempts. Follow-up question — What if the connection drops during commit? The result is unknown. I would look up a receipt committed with the update using the original request identity. An empty lookup while the attempt can still finish cannot prove rollback.',
  }],
  practice: 'Draw both dependencies in the failing schedule. Then replay it with a permanent team guard and identify the first read that must occur after the lock is held.',
  capstone: {
    title: 'Capstone — Prove the roster rule with two PostgreSQL sessions',
    scenario: 'In a disposable database create duty_team (id integer primary key) and duty_operator (team_id integer references duty_team(id), name text, active boolean not null, primary key (team_id, name)). Insert team 1 and two active rows, Ada and Ben.',
    steps: [
      'Start BEGIN ISOLATION LEVEL REPEATABLE READ in two connections. In both, run SELECT count(*) FROM duty_operator WHERE team_id = 1 AND active before either update. Both count 2. In each connection update only its own operator to active = false and commit. A fresh reader should count 0.',
      'Reset both rows to active after both attempts finish. Repeat with BEGIN ISOLATION LEVEL SERIALIZABLE. One of the two conflicting attempts must abort with 40001, which can occur before commit. Roll it back and start a fresh transaction. The new read counts 1, so the retried departure must be denied. Assert the persisted count.',
      'Reset again. At Read Committed, run SELECT id FROM duty_team WHERE id = 1 FOR UPDATE first in each transaction. Let the first session proceed only after the second has requested the lock. Execute the roster count in a separate statement after acquiring the lock. Show that the second session waits and then sees the first committed departure. Repeat with a rollback and confirm that the second session instead sees 2.',
    ],
    outcome: 'Both protected schedules preserve coverage, with a different observable cost and failure contract.',
  },
};

export const WRITE_SKEW_CHAPTERS = [
  {
    title: '1. Trace a decision that reads two rows',
    lesson: 'Each request reads the other operator’s status when deciding whether to leave. Ada’s decision depends on Ben remaining active, and Ben’s depends on Ada. The two writes target different rows, so a version check on only the row being changed can succeed twice. PostgreSQL Repeatable Read can allow both transactions to commit. In either serial order, the first departure would leave just one active operator and the second request would be denied.',
    diagram: 'Both active → both decide from that snapshot → apply two distinct row updates → nobody active',
    walkthrough: 'In this two-operator model, both calls to canLeave use the same immutable starting snapshot. Each sees the other operator active. Apply both previously approved changes to the committed state, using writeDeparture to model an update to just the selected row. The result is false for both Ada and Ben. Apply only Ada’s change and check again against that result. Ben is now denied.',
    whenToUse: 'Use a two-transaction trace when a business rule depends on rows that separate requests can update independently.',
    avoid: 'Avoid testing only simultaneous updates to one row. That tests a different conflict and can miss this schedule.',
    example: `record DutySnapshot(boolean adaActive, boolean benActive) {
  enum Operator { ADA, BEN }

  boolean isActive(Operator operator) {
    return switch (operator) {
      case ADA -> adaActive;
      case BEN -> benActive;
    };
  }

  boolean canLeave(Operator operator) {
    return isActive(operator) && adaActive && benActive;
  }

  // Models a previously approved write to one row, with no fresh check.
  DutySnapshot writeDeparture(Operator operator) {
    return switch (operator) {
      case ADA -> new DutySnapshot(false, benActive);
      case BEN -> new DutySnapshot(adaActive, false);
    };
  }
}`,
    authoredPractice: true,
    exercise: 'Use the initial snapshot to approve each departure. Apply the results in both commit orders, then compare with reconsidering the second request after the first commit.',
    quiz: 'Why can both row updates pass an optimistic version check?',
    answer: 'Each version belongs to only one row. Ada’s write can leave Ben’s version unchanged even though Ben’s approval depended on Ada remaining active.',
  },
  {
    title: '2. Check and write under one team guard',
    lesson: 'The Java example uses a monitor as the shared guard for one roster in one process. Callers submit the operator identity and the roster checks current state under that guard. In PostgreSQL at Read Committed, begin a transaction, lock the existing team row with SELECT … FOR UPDATE and verify it exists. Run the roster read in a separate statement after acquiring the lock so it gets a new snapshot. Decide and write using the same connection, then end the transaction. Keep the guard row stable for the lifetime of the team. For operations spanning teams, lock every affected team in a consistent order before checking either roster.',
    diagram: 'Acquire team guard → read current roster → apply or deny → end transaction and release guard',
    walkthrough: 'Ada takes the monitor first and leaves. Ben enters later, sees Ada inactive, and gets LAST_ACTIVE. A duplicate call to leave for Ada gets ALREADY_OFF, without writing again. The model only allows departures and owns one roster for its whole lifetime. A reactivation workflow could make a delayed old request harmful. Bind the command to an authorized team and expected roster generation in that workflow, and check that generation under the same guard. In the database, every path that can reduce coverage must obey the guard, including deletions and moving an operator between teams.',
    whenToUse: 'Use a stable guard row for an invariant with a natural key such as a team or account. Measure how long contenders wait for that key.',
    avoid: 'Avoid using a JVM lock across service replicas. Avoid importing the Read Committed protocol into Repeatable Read by changing only the isolation setting. Waiting for a lock does not refresh an already-established snapshot.',
    example: `final class GuardedDutyRoster {
  enum Result { LEFT, ALREADY_OFF, LAST_ACTIVE }

  private DutySnapshot roster;

  GuardedDutyRoster(DutySnapshot initial) {
    if (initial == null || (!initial.adaActive() && !initial.benActive())) {
      throw new IllegalArgumentException("At least one active operator required");
    }
    roster = initial;
  }

  synchronized Result leave(DutySnapshot.Operator operator) {
    if (!roster.isActive(operator)) return Result.ALREADY_OFF;
    if (!roster.canLeave(operator)) return Result.LAST_ACTIVE;
    roster = roster.writeDeparture(operator);
    return Result.LEFT;
  }

  synchronized DutySnapshot snapshot() {
    return roster;
  }
}`,
    authoredPractice: true,
    exercise: 'Submit both departures concurrently and then replay the winner. Assert one LEFT, one LAST_ACTIVE, one ALREADY_OFF on replay, and one operator still active.',
    quiz: 'Why count the operators in a separate statement after taking the database lock?',
    answer: 'At Read Committed each statement gets its own snapshot. The count starts after the previous guard holder committed, so it sees that departure. A count in the lock-acquiring statement can use a snapshot taken before the wait.',
  },
  {
    title: '3. Retry the transaction from a fresh snapshot',
    lesson: 'With Serializable, each overlapping operation checks the invariant and makes its change inside a Serializable transaction. PostgreSQL monitors dependencies including whether a concurrent write would have changed an earlier read. It can reject the execution with SQLSTATE 40001, the database error code for a serialization failure. Retry from a new transaction, including reads and business decisions. The new snapshot can legitimately turn an earlier approval into a denial. Publish a result only after successful commit. Map a transport failure during commit to UNKNOWN when commit cannot be confirmed. A caller timeout or cancellation does not establish a rollback.',
    diagram: '40001 → unwind → recheck budget → start a fresh transaction | lost commit response → reconcile',
    walkthrough: 'The Java function is a pure retry policy. Pass a confirmed outcome from the transaction owner. attemptsUsed includes the failed attempt. remainingMillis comes from the original monotonic deadline after cleanup and backoff. Exactly zero time left ends retries. Before starting another transaction, recheck cancellation and budget, and bound acquisition, lock and statement waits. The owner is responsible for ending the transaction, closing statements and result sets, and returning or discarding the connection through the pool. Roll back on an abort, then release the connection before backoff. If cleanup also fails, preserve the original evidence and discard the broken connection as required by the pool. Never let an old callback start or complete work for a replacement request. A synchronous owner completes cleanup before advancing. An asynchronous adapter also needs attempt identity checks.',
    whenToUse: 'Use a bounded whole-transaction retry when PostgreSQL confirms a serialization abort and every effect can safely be recomputed.',
    avoid: 'Avoid repeating just the last UPDATE or calling an external notification service inside the transaction. Commit a receipt and, if needed, an outbox row with the roster change, then send asynchronously. On unknown commit, reconcile against authoritative storage using the same scoped operation ID and intent. A missing receipt alone can be inconclusive.',
    example: `final class RosterRetry {
  enum Failure { SERIALIZATION_ABORT, COMMIT_UNKNOWN, OTHER }
  enum Action { RETRY_TRANSACTION, RECONCILE, STOP }

  static Action afterFailure(Failure failure, int attemptsUsed, int maxAttempts,
                             long remainingMillis, boolean cancelled) {
    java.util.Objects.requireNonNull(failure);
    if (attemptsUsed < 1 || maxAttempts < attemptsUsed || remainingMillis < 0) {
      throw new IllegalArgumentException("Invalid attempt budget");
    }
    if (failure == Failure.COMMIT_UNKNOWN) return Action.RECONCILE;
    if (failure == Failure.SERIALIZATION_ABORT
        && attemptsUsed < maxAttempts && remainingMillis > 0 && !cancelled) {
      return Action.RETRY_TRANSACTION;
    }
    return Action.STOP;
  }
}`,
    authoredPractice: true,
    exercise: 'Classify a confirmed 40001 with time remaining, the same error exactly at the deadline, and a lost commit acknowledgement after cancellation. Explain what information must survive the request.',
    quiz: 'What changes between the original transaction and its retry?',
    answer: 'The operation identity and overall deadline stay fixed. The new transaction gets a fresh snapshot and recomputes the decision. A lost commit acknowledgement instead requires recovering evidence of the original outcome.',
  },
];
