import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

final class EventTimeWindowExampleChecks {
  public static void main(String[] args) throws Exception {
    windowBoundaries();
    partitionProgress();
    stateAndLateArrivals();
    replaySlowPartition();
    concurrentCompletion();
    recoverFinalCount();
    System.out.println("Event-time window checks passed");
  }

  private static void windowBoundaries() {
    check(ScanWindow.endExclusive(0, 10_000) == 10_000, "epoch starts first bucket");
    check(ScanWindow.endExclusive(9_999, 10_000) == 10_000, "last instant in first bucket");
    check(ScanWindow.endExclusive(10_000, 10_000) == 20_000, "end belongs to next bucket");
    check(ScanWindow.endExclusive(Long.MAX_VALUE - 1, 1) == Long.MAX_VALUE,
        "largest representable end");
    rejects(ArithmeticException.class, () -> ScanWindow.endExclusive(Long.MAX_VALUE, 1));
    rejects(IllegalArgumentException.class, () -> ScanWindow.endExclusive(-1, 1));
    rejects(IllegalArgumentException.class, () -> ScanWindow.endExclusive(0, 0));

    check(!ScanCutoff.isClosed(-1, 10_000, 0), "unknown progress holds the window open");
    check(!ScanCutoff.isClosed(11_999, 10_000, 2_000), "before grace cutoff");
    check(ScanCutoff.isClosed(12_000, 10_000, 2_000), "at grace cutoff");
    check(ScanCutoff.isClosed(12_001, 10_000, 2_000), "past grace cutoff");
    check(ScanCutoff.isClosed(10_000, 10_000, 0), "zero grace");
    rejects(IllegalArgumentException.class, () -> ScanCutoff.isClosed(-2, 1, 0));
    rejects(IllegalArgumentException.class, () -> ScanCutoff.isClosed(0, 0, 0));
    rejects(IllegalArgumentException.class, () -> ScanCutoff.isClosed(0, 1, -1));
    rejects(ArithmeticException.class, () -> ScanCutoff.isClosed(-1, Long.MAX_VALUE, 1));
  }

  private static void partitionProgress() {
    rejects(IllegalArgumentException.class, () -> new ScanFrontier(0));
    var frontier = new ScanFrontier(2);
    check(frontier.update(0, 15_000, false) == -1, "unannounced active input blocks");
    check(frontier.update(1, 11_000, false) == 11_000, "slow input holds progress");
    rejects(IllegalArgumentException.class, () -> frontier.update(1, 10_999, true));
    rejects(IllegalArgumentException.class, () -> frontier.update(2, 12_000, false));
    rejects(IllegalArgumentException.class, () -> frontier.update(0, -2, false));
    check(frontier.update(0, 15_000, false) == 11_000, "invalid update does not idle input");
    check(frontier.update(1, 11_000, true) == 15_000, "idle input is excluded");
    check(frontier.update(0, 15_000, true) == 15_000, "all idle preserves the frontier");
    check(frontier.update(1, 11_000, false) == 15_000, "resume cannot rewind");
    check(frontier.update(0, 20_000, false) == 15_000, "lagging input still blocks");
    check(frontier.update(1, 16_000, false) == 16_000, "resumed input catches up");
    var single = new ScanFrontier(1);
    check(single.update(0, Long.MAX_VALUE, false) == Long.MAX_VALUE, "max is valid progress");
  }

  private static void stateAndLateArrivals() {
    var counter = new ScanCounter(10_000, 2_000, 2, 2);
    rejects(IllegalArgumentException.class, () -> new ScanCounter(10_000, 0, 0, 2));
    rejects(IllegalArgumentException.class, () -> counter.accept(null, 0));
    rejects(IllegalArgumentException.class, () -> counter.accept("", 0));
    rejects(IllegalArgumentException.class, () -> counter.accept(" ", 0));
    rejects(IllegalArgumentException.class, () -> counter.accept("a".repeat(129), 0));
    rejects(IllegalArgumentException.class, () -> counter.accept("a", -1));
    check(counter.advance(11_999).isEmpty(), "empty windows produce no output");
    check(counter.accept("next", 10_000) == ScanCounter.Admission.COUNTED, "next bucket");
    check(counter.accept("a", 8_000) == ScanCounter.Admission.COUNTED, "grace accepts old scan");
    check(counter.accept("b", 9_999) == ScanCounter.Admission.COUNTED, "second distinct scan");
    check(counter.accept("a", 8_000) == ScanCounter.Admission.DUPLICATE, "full bucket deduplicates");
    check(counter.accept("c", 9_000) == ScanCounter.Admission.CAPACITY, "ID capacity");
    check(counter.accept("future", 20_000) == ScanCounter.Admission.CAPACITY, "window capacity");
    var first = counter.advance(12_000);
    check(first.equals(List.of(new ScanCounter.Count(10_000, 2))), "exact cutoff and final count");
    rejects(UnsupportedOperationException.class, () -> first.clear());
    check(counter.accept("a", 8_000) == ScanCounter.Admission.TOO_LATE, "duplicate after eviction");
    check(counter.accept("c", 9_000) == ScanCounter.Admission.TOO_LATE, "new late scan");
    check(counter.advance(12_000).isEmpty(), "same frontier cannot emit twice");
    rejects(IllegalArgumentException.class, () -> counter.advance(11_999));
    check(counter.accept("future", 20_000) == ScanCounter.Admission.COUNTED, "eviction frees capacity");
    check(counter.advance(32_000).equals(List.of(
        new ScanCounter.Count(20_000, 1), new ScanCounter.Count(30_000, 1))), "ordered drain");

    var overflow = new ScanCounter(1, 1, 1, 1);
    rejects(ArithmeticException.class, () -> overflow.accept("bad", Long.MAX_VALUE - 1));
    check(overflow.accept("good", 0) == ScanCounter.Admission.COUNTED, "invalid scan reserves no state");
    check(overflow.advance(Long.MAX_VALUE).equals(List.of(new ScanCounter.Count(1, 1))),
        "valid state still drains after invalid scan");
  }

  private static void concurrentCompletion() throws Exception {
    var counter = new ScanCounter(10, 2, 1, 3);
    var duplicates = race(() -> counter.accept("a", 9), () -> counter.accept("a", 9));
    check(duplicates.containsAll(List.of(ScanCounter.Admission.COUNTED,
        ScanCounter.Admission.DUPLICATE)), "concurrent duplicate counted once");
    var results = race(() -> counter.advance(12), () -> counter.advance(12));
    check(results.containsAll(List.of(List.of(new ScanCounter.Count(10, 1)), List.of())),
        "concurrent close returns exactly one output");

    var second = new ScanCounter(10, 2, 1, 3);
    second.accept("a", 0);
    var pool = Executors.newFixedThreadPool(2);
    try {
      var start = new CyclicBarrier(2);
      Future<ScanCounter.Admission> admission = pool.submit(() -> {
        start.await(5, TimeUnit.SECONDS);
        return second.accept("b", 9);
      });
      Future<List<ScanCounter.Count>> close = pool.submit(() -> {
        start.await(5, TimeUnit.SECONDS);
        return second.advance(12);
      });
      var accepted = admission.get(5, TimeUnit.SECONDS);
      int expected = switch (accepted) {
        case COUNTED -> 2;
        case TOO_LATE -> 1;
        default -> throw new AssertionError("Unexpected admission " + accepted);
      };
      check(close.get(5, TimeUnit.SECONDS).equals(List.of(new ScanCounter.Count(10, expected))),
          "admission and close agree");
    } finally {
      pool.shutdownNow();
      check(pool.awaitTermination(5, TimeUnit.SECONDS), "race executor terminated");
    }
  }

  private static void replaySlowPartition() {
    for (boolean excludeIdle : List.of(false, true)) {
      var counter = new ScanCounter(10_000, 2_000, 2, 3);
      var frontier = new ScanFrontier(2);
      counter.accept("initial", 7_000);
      counter.advance(frontier.update(0, 15_000, false));
      counter.advance(frontier.update(1, 11_000, false));
      if (excludeIdle) {
        check(counter.advance(frontier.update(1, 11_000, true))
            .equals(List.of(new ScanCounter.Count(10_000, 1))), "idle path finalizes early");
        counter.advance(frontier.update(1, 11_000, false));
        check(counter.accept("delayed", 8_000) == ScanCounter.Admission.TOO_LATE,
            "resumed input cannot reopen the bucket");
      } else {
        check(counter.accept("delayed", 8_000) == ScanCounter.Admission.COUNTED,
            "waiting admits delayed scan");
        check(counter.advance(frontier.update(1, 12_000, false))
            .equals(List.of(new ScanCounter.Count(10_000, 2))), "waiting path includes both scans");
      }
    }
  }

  private static void recoverFinalCount() throws Exception {
    var slot = new FinalScanCount();
    check(slot.write(1, 42) == FinalScanCount.Write.STALE_OWNER, "initially no owner");
    check(slot.takeOver(1), "first owner");
    rejects(IllegalArgumentException.class, () -> slot.write(1, 0));
    rejects(IllegalArgumentException.class, () -> slot.write(0, 42));
    var writes = race(() -> slot.write(1, 42), () -> slot.write(1, 42));
    check(writes.containsAll(List.of(FinalScanCount.Write.STORED, FinalScanCount.Write.CONFIRMED)),
        "concurrent replay makes only one write");
    check(slot.takeOver(2), "new owner");
    check(!slot.takeOver(1) && !slot.takeOver(2), "old and same epochs cannot reset ownership");
    check(slot.write(1, 42) == FinalScanCount.Write.STALE_OWNER, "stale duplicate cannot confirm");
    check(slot.write(3, 42) == FinalScanCount.Write.STALE_OWNER, "future epoch needs takeover");
    check(slot.write(2, 43) == FinalScanCount.Write.CONFLICT, "same key, different value");
    check(slot.write(2, 42) == FinalScanCount.Write.CONFIRMED, "retained value after lost ack");

    var replacement = new FinalScanCount();
    replacement.takeOver(1);
    var decisions = EventTimeWindowExampleChecks.<Object>race(
        () -> replacement.write(1, 42), () -> replacement.takeOver(2));
    check(decisions.get(1).equals(true), "takeover succeeds");
    var newWrite = replacement.write(2, 42);
    check(decisions.get(0) == FinalScanCount.Write.STORED
            ? newWrite == FinalScanCount.Write.CONFIRMED
            : decisions.get(0) == FinalScanCount.Write.STALE_OWNER
                && newWrite == FinalScanCount.Write.STORED,
        "takeover and late completion agree on durable state");
  }

  private static <T> List<T> race(Callable<T> first, Callable<T> second) throws Exception {
    var pool = Executors.newFixedThreadPool(2);
    try {
      var start = new CyclicBarrier(2);
      Future<T> a = pool.submit(() -> {
        start.await(5, TimeUnit.SECONDS);
        return first.call();
      });
      Future<T> b = pool.submit(() -> {
        start.await(5, TimeUnit.SECONDS);
        return second.call();
      });
      return List.of(a.get(5, TimeUnit.SECONDS), b.get(5, TimeUnit.SECONDS));
    } finally {
      pool.shutdownNow();
      check(pool.awaitTermination(5, TimeUnit.SECONDS), "race executor terminated");
    }
  }

  private static void rejects(Class<? extends RuntimeException> type, Runnable work) {
    try {
      work.run();
    } catch (RuntimeException actual) {
      if (type.isInstance(actual)) return;
      throw new AssertionError("Expected " + type.getSimpleName(), actual);
    }
    throw new AssertionError("Expected " + type.getSimpleName());
  }

  private static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
