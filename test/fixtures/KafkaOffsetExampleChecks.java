import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

final class KafkaOffsetExampleChecks {
  public static void main(String[] args) throws Exception {
    prefixDoesNotSkipUnfinishedRecords();
    batchOwnsItsInputAndKeepsBoundedState();
    assignmentRejectsLateWork();
    replayConfirmsExactlyOneAuditRow();
    replayCanAdvanceAfterAnUnacknowledgedWrite();
    System.out.println("Kafka offset commit checks passed");
  }

  private static void prefixDoesNotSkipUnfinishedRecords() {
    long[] offsets = {40, 44, 47};
    long[] expected = {40, 44, 40, 47, 40, 44, 40, 50};
    for (int mask = 0; mask < expected.length; mask++) {
      boolean[] durable = {(mask & 1) != 0, (mask & 2) != 0, (mask & 4) != 0};
      check(OffsetPrefix.restartAt(offsets, durable, 50) == expected[mask], "Completion subset " + mask);
    }
    check(OffsetPrefix.restartAt(new long[0], new boolean[0], 0) == 0, "Empty input keeps safe position");
    check(OffsetPrefix.restartAt(new long[]{Long.MAX_VALUE - 1}, new boolean[]{true}, Long.MAX_VALUE)
        == Long.MAX_VALUE, "No synthetic offset arithmetic");
    invalid(() -> OffsetPrefix.restartAt(null, new boolean[0], 0));
    invalid(() -> OffsetPrefix.restartAt(new long[0], null, 0));
    invalid(() -> OffsetPrefix.restartAt(new long[0], new boolean[0], -1));
    invalid(() -> OffsetPrefix.restartAt(new long[]{0}, new boolean[0], 1));
    invalid(() -> OffsetPrefix.restartAt(new long[]{-1}, new boolean[]{true}, 1));
    invalid(() -> OffsetPrefix.restartAt(new long[]{1, 1}, new boolean[2], 3));
    invalid(() -> OffsetPrefix.restartAt(new long[]{2, 1}, new boolean[2], 3));
    invalid(() -> OffsetPrefix.restartAt(new long[]{1}, new boolean[]{true}, 1));
  }

  private static void batchOwnsItsInputAndKeepsBoundedState() {
    long[] offsets = {40, 44, 47};
    OffsetBatch batch = new OffsetBatch(offsets, 50, 3);
    offsets[0] = 41;
    check(batch.restartAt() == 40 && !batch.drained(), "Poll snapshot survives caller mutation");
    check(!batch.markDurable(41), "Undelivered hole cannot complete");
    check(batch.markDurable(47) && !batch.markDurable(47), "Duplicate completion changes nothing");
    check(batch.restartAt() == 40, "Unfinished or cancelled head blocks the suffix");
    check(batch.markDurable(40) && batch.restartAt() == 44, "Advance exactly to next unfinished");
    check(batch.markDurable(44) && batch.drained() && batch.restartAt() == 50, "Use captured next position");
    invalid(() -> new OffsetBatch(null, 0, 3));
    invalid(() -> new OffsetBatch(new long[0], 0, 3));
    invalid(() -> new OffsetBatch(new long[]{0, 1}, 2, 1));
    invalid(() -> new OffsetBatch(new long[]{0}, 1, 0));
  }

  private static void assignmentRejectsLateWork() {
    OffsetAssignment owner = new OffsetAssignment();
    check(owner.restartAt(null).isEmpty() && !owner.complete(null, 40), "No assignment");
    OffsetAssignment.Token first = owner.assign();
    check(owner.restartAt(first).isEmpty() && !owner.complete(first, 40), "No registered batch");
    owner.register(first, new long[]{40}, 44, 1);
    illegalState(() -> owner.register(first, new long[]{44}, 50, 1));
    illegalState(owner::assign);
    owner.retire(first);
    check(owner.restartAt(first).isEmpty(), "Retired candidate discarded");

    OffsetAssignment.Token second = owner.assign();
    owner.register(second, new long[]{40}, 44, 1);
    owner.retire(first);
    illegalState(() -> owner.register(first, new long[]{40}, 44, 1));
    check(!owner.complete(first, 40) && !owner.complete(null, 40), "Stale success cannot complete replay");
    check(owner.restartAt(second).orElseThrow() == 40, "Replacement remains at the open record");
    check(owner.complete(second, 40) && !owner.complete(second, 40), "Only current first completion applies");
    invalid(() -> owner.register(second, new long[]{43}, 50, 1));
    check(owner.restartAt(second).orElseThrow() == 44, "Rejected batch preserves progress");
    owner.register(second, new long[]{44, 47}, 50, 2);
    check(!owner.complete(second, 40) && owner.restartAt(second).orElseThrow() == 44,
        "Delayed duplicate from a previous batch cannot complete the next one");
  }

  private static void replayConfirmsExactlyOneAuditRow() throws Exception {
    ParcelAuditRows rows = new ParcelAuditRows();
    ParcelAuditRows.Delivery delivery = new ParcelAuditRows.Delivery("parcel-audit-v1", 0, 40);
    var workers = Executors.newFixedThreadPool(2);
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try {
      var first = workers.submit(() -> {
        ready.countDown();
        check(start.await(5, TimeUnit.SECONDS), "Start signal for first worker");
        return rows.write(delivery, "scan-7");
      });
      var second = workers.submit(() -> {
        ready.countDown();
        check(start.await(5, TimeUnit.SECONDS), "Start signal for second worker");
        return rows.write(delivery, "scan-7");
      });
      check(ready.await(5, TimeUnit.SECONDS), "Both workers are ready");
      start.countDown();
      check(first.get(5, TimeUnit.SECONDS) ^ second.get(5, TimeUnit.SECONDS), "One insert wins");
    } finally {
      workers.shutdownNow();
      check(workers.awaitTermination(5, TimeUnit.SECONDS), "Executor terminated");
    }

    // Simulate replay without using either worker's acknowledgement.
    check(!rows.write(new ParcelAuditRows.Delivery("parcel-audit-v1", 0, 40), "scan-7"),
        "Replay confirms the durable-effect stand-in by value equality");
    illegalState(() -> rows.write(delivery, "different scan"));
    check(!rows.write(delivery, "scan-7"), "Conflict preserves original row");
    for (var distinct : List.of(
        new ParcelAuditRows.Delivery("parcel-audit-v2", 0, 40),
        new ParcelAuditRows.Delivery("parcel-audit-v1", 1, 40),
        new ParcelAuditRows.Delivery("parcel-audit-v1", 0, 44))) {
      check(rows.write(distinct, "scan-7"), "Every identity field separates effects");
    }
    invalid(() -> rows.write(null, "scan-7"));
    invalid(() -> rows.write(delivery, null));
    invalid(() -> rows.write(delivery, " "));
    invalid(() -> new ParcelAuditRows.Delivery(null, 0, 0));
    invalid(() -> new ParcelAuditRows.Delivery("", 0, 0));
    invalid(() -> new ParcelAuditRows.Delivery("stream", -1, 0));
    invalid(() -> new ParcelAuditRows.Delivery("stream", 0, -1));
  }

  private static void replayCanAdvanceAfterAnUnacknowledgedWrite() {
    var owner = new OffsetAssignment();
    var rows = new ParcelAuditRows();
    var delivery = new ParcelAuditRows.Delivery("parcels", 2, 40);
    var original = owner.assign();
    owner.register(original, new long[]{40}, 44, 1);
    check(rows.write(delivery, "scan-12"), "Original effect written before acknowledgement is lost");
    check(owner.restartAt(original).orElseThrow() == 40, "Unknown result alone cannot advance");
    owner.retire(original);

    var replacement = owner.assign();
    owner.register(replacement, new long[]{40}, 44, 1);
    check(!owner.complete(original, 40), "Delayed original result discarded");
    check(!rows.write(delivery, "scan-12"), "Replay verifies the same effect");
    check(owner.complete(replacement, 40) && owner.restartAt(replacement).orElseThrow() == 44,
        "Verified replay lets the current owner advance");
  }

  private static void invalid(Runnable operation) {
    try {
      operation.run();
    } catch (IllegalArgumentException expected) {
      return;
    }
    throw new AssertionError("Expected invalid input rejection");
  }

  private static void illegalState(Runnable operation) {
    try {
      operation.run();
    } catch (IllegalStateException expected) {
      return;
    }
    throw new AssertionError("Expected invalid state rejection");
  }

  private static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
