import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

final class ReadYourWritesExampleChecks {
  private static final String SCOPE = "merchant/profile/incarnation";
  private static final String OTHER = "merchant/profile/recreated";

  public static void main(String[] args) throws Exception {
    floorContract();
    sessionContract();
    requestContract();
    projectionContract();
    System.out.println("Read-your-writes checks passed");
  }

  private static void floorContract() {
    var floor = new ProfileFloor(SCOPE, 8);
    check(!floor.admits(SCOPE, 7) && floor.admits(new String(SCOPE), 8)
        && floor.admits(SCOPE, 9), "inclusive floor and value equality");
    check(!floor.admits(SCOPE, -1) && !floor.admits(OTHER, 100),
        "bare miss and other incarnation");
    check(new ProfileFloor(SCOPE, Long.MAX_VALUE).admits(SCOPE, Long.MAX_VALUE),
        "largest positive revision qualifies without overflow");
    rejects(IllegalArgumentException.class, () -> new ProfileFloor(null, 8));
    rejects(IllegalArgumentException.class, () -> new ProfileFloor("", 8));
    rejects(IllegalArgumentException.class, () -> new ProfileFloor(SCOPE, 0));
    rejects(IllegalArgumentException.class, () -> floor.admits(OTHER, -2));
    rejects(IllegalArgumentException.class, () -> floor.admits(SCOPE, 0));
    rejects(IllegalArgumentException.class, () -> floor.admits(" ", 8));
    rejects(IllegalArgumentException.class, () -> floor.admits(null, 8));
  }

  private static void sessionContract() throws Exception {
    var session = session();
    check(session.accept(SCOPE, 9) == ProfileReadSession.Observation.ACCEPTED, "new receipt");
    check(session.accept(SCOPE, 9) == ProfileReadSession.Observation.ACCEPTED, "duplicate receipt");
    check(session.accept(SCOPE, 8) == ProfileReadSession.Observation.INELIGIBLE,
        "out-of-order receipt cannot regress floor");
    race(() -> session.accept(SCOPE, 11), () -> session.accept(SCOPE, 12));
    check(session.accept(SCOPE, 11) == ProfileReadSession.Observation.INELIGIBLE
        && session.accept(SCOPE, 12) == ProfileReadSession.Observation.ACCEPTED,
        "parallel completion preserves the maximum");
    session.retire();
    check(session.accept(SCOPE, 13) == ProfileReadSession.Observation.RETIRED,
        "old callback cannot publish after retirement");
    check(session().accept(SCOPE, 8) == ProfileReadSession.Observation.ACCEPTED,
        "replacement has independent ownership");
    rejects(NullPointerException.class, () -> new ProfileReadSession(null));
  }

  private static void requestContract() {
    var session = session();
    var reserves = new AtomicInteger();
    var read = new ProfileReadAttempt(session, 30, () -> reserves.incrementAndGet() == 1);
    check(read.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 9, 1) == ProfileReadAttempt.Action.IGNORE,
        "authority cannot reply before dispatch");
    check(read.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 7, 29) == ProfileReadAttempt.Action.READ_AUTHORITY,
        "behind projection starts fallback");
    check(read.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 99, 29) == ProfileReadAttempt.Action.IGNORE,
        "duplicate projection callback cannot dispatch or publish again");
    check(read.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 9, 30) == ProfileReadAttempt.Action.FAIL,
        "exact deadline wins over qualifying result");
    check(read.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 9, 31) == ProfileReadAttempt.Action.IGNORE
        && reserves.get() == 1, "late callback cannot reopen the attempt or reacquire a permit");
    check(session.accept(SCOPE, 8) == ProfileReadSession.Observation.ACCEPTED,
        "late completion cannot advance floor");
    var retry = new ProfileReadAttempt(session, 30, () -> false);
    check(retry.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 7, 1) == ProfileReadAttempt.Action.FAIL,
        "a retry still rejects lag and capacity exhaustion");
    var current = new ProfileReadAttempt(session, 30, () -> true);
    check(current.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, -1, 1) == ProfileReadAttempt.Action.READ_AUTHORITY,
        "unversioned miss proceeds to fallback");
    session.accept(SCOPE, 10);
    check(current.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 9, 2) == ProfileReadAttempt.Action.FAIL,
        "fallback checks the current session floor and cannot retry again");
    var fresh = new ProfileReadAttempt(session, 30, () -> { throw new AssertionError("unneeded reservation"); });
    check(fresh.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 10, 1) == ProfileReadAttempt.Action.PUBLISH,
        "eligible projection needs no fallback");
    fresh.cancel();
    check(fresh.stage() == ProfileReadAttempt.Stage.READY, "a completed decision remains terminal");
    check(fresh.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 11, 2) == ProfileReadAttempt.Action.IGNORE,
        "duplicate successful report cannot publish twice");
    var success = new ProfileReadAttempt(session, 30, () -> true);
    check(success.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 8, 1) == ProfileReadAttempt.Action.READ_AUTHORITY
        && success.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 10, 29) == ProfileReadAttempt.Action.PUBLISH,
        "a timely fallback may publish");
    var cancelled = new ProfileReadAttempt(session, 30, () -> true);
    cancelled.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 8, 1);
    cancelled.cancel();
    check(cancelled.reply(ProfileReadAttempt.Stage.AUTHORITY, SCOPE, 11, 2) == ProfileReadAttempt.Action.IGNORE
        && cancelled.stage() == ProfileReadAttempt.Stage.CANCELLED, "cancellation beats late fallback");
    var retired = new ProfileReadAttempt(session, 30, () -> { throw new AssertionError("retired reservation"); });
    session.retire();
    check(retired.reply(ProfileReadAttempt.Stage.PROJECTION, SCOPE, 8, 1) == ProfileReadAttempt.Action.IGNORE
        && retired.stage() == ProfileReadAttempt.Stage.CANCELLED, "retirement prevents fallback or publication");
    var silent = new ProfileReadAttempt(session(), 30, () -> false);
    check(!silent.expire(29) && silent.expire(30) && !silent.expire(31)
        && silent.stage() == ProfileReadAttempt.Stage.UNAVAILABLE, "deadline fires once without any callback");
    rejects(IllegalArgumentException.class, () -> silent.expire(-1));
    rejects(IllegalArgumentException.class, () -> new ProfileReadAttempt(session(), 0, () -> false));
    rejects(NullPointerException.class, () -> new ProfileReadAttempt(session(), 30, null));
  }

  private static void projectionContract() throws Exception {
    var original = snapshot(7, "Cedar");
    var rename = snapshot(8, "Cedar Studio");
    var deletion = new ProfileProjection.Snapshot(new ProfileFloor(SCOPE, 9), Optional.empty());
    var projection = new ProfileProjection(original);
    race(() -> projection.apply(rename), () -> projection.apply(deletion));
    check(projection.read().equals(deletion), "parallel rename and delete retain the newer snapshot");
    check(!projection.apply(rename) && !projection.apply(deletion), "old replay and duplicate are no-ops");
    check(new ProfileFloor(SCOPE, 8).admits(deletion.version().scope(), deletion.version().revision())
        && projection.read().displayName().isEmpty(), "qualified deletion proves absence");
    rejects(IllegalStateException.class, () -> projection.apply(snapshot(9, "Resurrected")));
    rejects(IllegalArgumentException.class, () -> projection.apply(null));
    rejects(IllegalArgumentException.class,
        () -> projection.apply(new ProfileProjection.Snapshot(new ProfileFloor(OTHER, 10), Optional.empty())));
    rejects(IllegalArgumentException.class,
        () -> new ProfileProjection.Snapshot(new ProfileFloor(SCOPE, 10), null));
    rejects(IllegalArgumentException.class, () -> snapshot(10, ""));
    check(projection.read().equals(deletion) && projection.apply(snapshot(10, "New name")),
        "rejections preserve the current state and newer snapshots can replace it");
  }

  private static void race(Callable<?> first, Callable<?> second) throws Exception {
    var pool = Executors.newFixedThreadPool(2);
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try {
      var tasks = List.of(first, second).stream().map(task -> pool.submit(() -> {
        ready.countDown();
        check(start.await(5, TimeUnit.SECONDS), "race did not start");
        return task.call();
      })).toList();
      check(ready.await(5, TimeUnit.SECONDS), "workers did not reach the start barrier");
      start.countDown();
      for (var task : tasks) task.get(5, TimeUnit.SECONDS);
    } finally {
      pool.shutdownNow();
      check(pool.awaitTermination(5, TimeUnit.SECONDS), "workers did not terminate");
    }
  }

  private static ProfileReadSession session() {
    return new ProfileReadSession(new ProfileFloor(SCOPE, 8));
  }

  private static ProfileProjection.Snapshot snapshot(long revision, String name) {
    return new ProfileProjection.Snapshot(new ProfileFloor(SCOPE, revision), Optional.of(name));
  }

  private static void rejects(Class<? extends RuntimeException> expected, Runnable action) {
    try {
      action.run();
    } catch (RuntimeException error) {
      if (expected.isInstance(error)) return;
      throw error;
    }
    throw new AssertionError("Expected " + expected.getSimpleName());
  }

  private static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
