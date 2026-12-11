import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

final class WriteSkewExampleChecks {
  private static final DutySnapshot BOTH_ACTIVE = new DutySnapshot(true, true);
  private static final DutySnapshot.Operator ADA = DutySnapshot.Operator.ADA;
  private static final DutySnapshot.Operator BEN = DutySnapshot.Operator.BEN;

  public static void main(String[] args) throws Exception {
    checkWriteSkew();
    checkGuard();
    checkConcurrentDepartures();
    checkRetryPolicy();
    System.out.println("Write skew, roster guard and retry checks passed");
  }

  private static void checkWriteSkew() {
    expect(BOTH_ACTIVE.canLeave(ADA) && BOTH_ACTIVE.canLeave(BEN),
        "Both decisions approve from the original snapshot");
    var afterAda = BOTH_ACTIVE.writeDeparture(ADA);
    var afterBen = BOTH_ACTIVE.writeDeparture(BEN);
    expect(afterAda.equals(new DutySnapshot(false, true)), "Ada writes only her row");
    expect(afterBen.equals(new DutySnapshot(true, false)), "Ben writes only his row");
    var empty = new DutySnapshot(false, false);
    expect(afterAda.writeDeparture(BEN).equals(empty), "Ada then Ben loses all coverage");
    expect(afterBen.writeDeparture(ADA).equals(empty), "Ben then Ada loses all coverage");
    expect(!afterAda.canLeave(BEN) && !afterBen.canLeave(ADA), "Any fresh check denies");
    expect(!afterAda.canLeave(ADA) && !empty.canLeave(BEN), "Inactive operator cannot leave");
    reject(NullPointerException.class, () -> BOTH_ACTIVE.canLeave(null));
    reject(NullPointerException.class, () -> BOTH_ACTIVE.writeDeparture(null));
  }

  private static void checkGuard() {
    reject(IllegalArgumentException.class, () -> new GuardedDutyRoster(null));
    reject(IllegalArgumentException.class, () -> new GuardedDutyRoster(new DutySnapshot(false, false)));
    var roster = new GuardedDutyRoster(BOTH_ACTIVE);
    reject(NullPointerException.class, () -> roster.leave(null));
    expect(roster.snapshot().equals(BOTH_ACTIVE), "Invalid input leaves roster unchanged");
    expect(roster.leave(ADA) == GuardedDutyRoster.Result.LEFT, "First departure succeeds");
    expect(roster.leave(ADA) == GuardedDutyRoster.Result.ALREADY_OFF, "Duplicate leaves no effect");
    expect(roster.leave(BEN) == GuardedDutyRoster.Result.LAST_ACTIVE, "Fresh decision denies Ben");
    expect(roster.snapshot().equals(new DutySnapshot(false, true)), "Ada's departure is the only change");
  }

  private static void checkConcurrentDepartures() throws Exception {
    var pool = Executors.newFixedThreadPool(2);
    try {
      for (var secondOperator : DutySnapshot.Operator.values()) {
        for (int trial = 0; trial < 50; trial++) {
          var roster = new GuardedDutyRoster(BOTH_ACTIVE);
          var ready = new CountDownLatch(2);
          var start = new CountDownLatch(1);
          var first = pool.submit(() -> leaveTogether(roster, ADA, ready, start));
          var second = pool.submit(() -> leaveTogether(roster, secondOperator, ready, start));
          expect(ready.await(2, TimeUnit.SECONDS), "Both workers reach the start");
          start.countDown();
          var firstResult = first.get(2, TimeUnit.SECONDS);
          var secondResult = second.get(2, TimeUnit.SECONDS);
          var denied = secondOperator == ADA
              ? GuardedDutyRoster.Result.ALREADY_OFF : GuardedDutyRoster.Result.LAST_ACTIVE;
          expect((firstResult == GuardedDutyRoster.Result.LEFT && secondResult == denied)
              || (secondResult == GuardedDutyRoster.Result.LEFT && firstResult == denied),
              "Exactly one departure commits");
          var remaining = roster.snapshot();
          expect(remaining.adaActive() != remaining.benActive(), "Exactly one remains active");
          if (firstResult == GuardedDutyRoster.Result.LEFT) {
            expect(!remaining.adaActive(), "Ada's successful departure is visible");
          } else {
            expect(!remaining.isActive(secondOperator), "Second caller's departure is visible");
          }
        }
      }
    } finally {
      pool.shutdownNow();
      expect(pool.awaitTermination(2, TimeUnit.SECONDS), "Test workers terminate");
    }
  }

  private static GuardedDutyRoster.Result leaveTogether(
      GuardedDutyRoster roster, DutySnapshot.Operator operator,
      CountDownLatch ready, CountDownLatch start) throws InterruptedException {
    ready.countDown();
    expect(start.await(2, TimeUnit.SECONDS), "Start signal delivered");
    return roster.leave(operator);
  }

  private static void checkRetryPolicy() {
    for (var failure : RosterRetry.Failure.values()) {
      for (int attemptsUsed : new int[] {1, 2}) {
        for (long remaining : new long[] {0, 1, Long.MAX_VALUE}) {
          for (boolean cancelled : new boolean[] {false, true}) {
            var expected = switch (failure) {
              case COMMIT_UNKNOWN -> RosterRetry.Action.RECONCILE;
              case OTHER -> RosterRetry.Action.STOP;
              case SERIALIZATION_ABORT -> attemptsUsed == 1 && remaining != 0 && !cancelled
                  ? RosterRetry.Action.RETRY_TRANSACTION : RosterRetry.Action.STOP;
            };
            expect(RosterRetry.afterFailure(failure, attemptsUsed, 2, remaining, cancelled) == expected,
                "Retry decision for " + failure + "/" + attemptsUsed + "/" + remaining + "/" + cancelled);
          }
        }
      }
    }

    var abort = RosterRetry.Failure.SERIALIZATION_ABORT;
    reject(IllegalArgumentException.class, () -> RosterRetry.afterFailure(abort, 0, 2, 1, false));
    reject(IllegalArgumentException.class, () -> RosterRetry.afterFailure(abort, 2, 1, 1, false));
    reject(IllegalArgumentException.class, () -> RosterRetry.afterFailure(abort, 1, 2, -1, false));
    reject(NullPointerException.class, () -> RosterRetry.afterFailure(null, 1, 2, 1, false));

    var oldApproval = BOTH_ACTIVE.canLeave(BEN);
    var freshSnapshot = BOTH_ACTIVE.writeDeparture(ADA);
    var action = RosterRetry.afterFailure(abort, 1, 2, 1, false);
    expect(oldApproval && action == RosterRetry.Action.RETRY_TRANSACTION
        && !freshSnapshot.canLeave(BEN), "Retry recomputes the approval against the winner's state");
  }

  private static void reject(Class<? extends RuntimeException> type, Runnable attempt) {
    try {
      attempt.run();
    } catch (RuntimeException error) {
      if (type.isInstance(error)) return;
      throw error;
    }
    throw new AssertionError("Expected " + type.getSimpleName());
  }

  private static void expect(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
