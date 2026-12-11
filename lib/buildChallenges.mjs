// Original Java 17 exercises. Tests are visible practice checks, not a secure grading boundary.
const challenge = (id, title, track, difficulty, lesson, contract, signature, solution, cases, hints, explanation, followUp) => ({
  id, title, track, difficulty, lesson, contract, signature, solution, cases, hints, explanation, followUp, version: 1,
  starter: `import java.util.*;\nimport java.util.concurrent.*;\nimport java.util.concurrent.atomic.*;\n\nclass Solution {\n  ${signature} {\n    throw new UnsupportedOperationException("Implement ${id}");\n  }\n}\n`,
});
const check = (name, code, failure = false) => ({ name, code, failure });
export const BUILD_CHALLENGES = [
  challenge('downstream-timeout-budget', 'Derive a downstream timeout', 'System components', 'Easy', 'java-service-networking',
    'Given nonnegative now, deadline, response reserve, and a positive per-call cap in milliseconds, return the largest usable child timeout. It is the smaller of the cap and remaining time after the reserve. Return -1 when the deadline has expired or the reserve leaves no usable millisecond. Reject invalid inputs without overflowing.',
    'static long childTimeout(long now, long deadline, long reserve, long cap)',
    `static long childTimeout(long now, long deadline, long reserve, long cap) {
    if (now < 0 || deadline < 0 || reserve < 0 || cap < 1) throw new IllegalArgumentException();
    if (deadline <= now) return -1;
    long remaining = deadline - now;
    if (remaining <= reserve) return -1;
    return Math.min(remaining - reserve, cap);
  }`,
    [check('Cap a large budget', 'check(Solution.childTimeout(100,1000,100,500)==500);'), check('Exact boundaries', 'check(Solution.childTimeout(800,1000,100,500)==100); check(Solution.childTimeout(900,1000,100,500)==-1); check(Solution.childTimeout(1000,1000,0,1)==-1);', true), check('Large and invalid inputs', 'check(Solution.childTimeout(0,Long.MAX_VALUE,0,Long.MAX_VALUE)==Long.MAX_VALUE); reject(() -> Solution.childTimeout(-1,10,0,1)); reject(() -> Solution.childTimeout(0,10,0,0));', true)],
    ['Check expiry before subtracting now from the deadline.', 'Reserve response time before applying the child cap.'],
    'The calculation is O(1) and uses ordered subtraction to avoid overflow. It models a monotonic time domain; never compare wall-clock values from different machines. Production code must also propagate cancellation and classify whether a lost response left an unknown business outcome.',
    'How would retries share the same original deadline and operation identity?'),
  challenge('upload-byte-budget', 'Enforce an upload byte budget', 'System components', 'Easy', 'java-file-uploads-production',
    'Given a nonnegative current byte total, a nonnegative next chunk, and a nonnegative maximum, return the new total only when the chunk fits. Return -1 when it exceeds the remaining budget. Reject invalid inputs. The calculation must not overflow.',
    'static long acceptChunk(long written, int chunk, long maximum)',
    `static long acceptChunk(long written, int chunk, long maximum) {
    if (written < 0 || chunk < 0 || maximum < 0 || written > maximum) throw new IllegalArgumentException();
    return chunk > maximum - written ? -1 : written + chunk;
  }`,
    [check('Accept within budget', 'check(Solution.acceptChunk(7,3,10)==10);'), check('Reject without crossing the limit', 'check(Solution.acceptChunk(7,4,10)==-1); check(Solution.acceptChunk(10,0,10)==10);', true), check('Boundary and invalid inputs', 'check(Solution.acceptChunk(Long.MAX_VALUE,0,Long.MAX_VALUE)==Long.MAX_VALUE); reject(() -> Solution.acceptChunk(-1,0,1)); reject(() -> Solution.acceptChunk(2,0,1)); reject(() -> Solution.acceptChunk(0,-1,1));', true)],
    ['Validate the existing total before subtracting it from the maximum.', 'Compare the chunk with remaining capacity before adding it.'],
    'The check is O(1) and ordered to avoid addition overflow. It models one stream counter only; a real endpoint needs request, aggregate, concurrent-stream, storage, cancellation, and cleanup limits, plus streaming I/O that stops after rejection.',
    'How would you release a concurrent-upload permit exactly once when a client cancels mid-stream?'),
  { ...challenge('stable-feature-rollout', 'Assign a stable feature cohort', 'System components', 'Easy', 'java-feature-flags-production',
    'Given a nonblank flag key, cohort version, subject key, and a percentage from 0 through 100, return whether the subject is enabled. Form flagKey + "|" + cohortVersion + "|" + subject, take its Java String.hashCode(), and compute Math.floorMod(hash, 100). Enable exactly when that bucket is less than percent. Validate all inputs even at 0 and 100. For receipt-renderer / v1 / account-7 the bucket is 62: 62% disables and 63% enables. The same identifiers preserve the bucket; changing the percentage can change the variant. This local teaching algorithm is not authorization or a production cross-SDK rollout standard.',
    'static boolean enabled(String flagKey, String cohortVersion, String subject, int percent)',
    `static boolean enabled(String flagKey, String cohortVersion, String subject, int percent) {
    if (flagKey == null || flagKey.isBlank() || cohortVersion == null || cohortVersion.isBlank() || subject == null || subject.isBlank() || percent < 0 || percent > 100) throw new IllegalArgumentException();
    if (percent == 0) return false;
    if (percent == 100) return true;
    int bucket = Math.floorMod((flagKey + "|" + cohortVersion + "|" + subject).hashCode(), 100);
    return bucket < percent;
  }`,
    [check('Known intermediate threshold', 'check(!Solution.enabled("receipt-renderer","v1","account-7",62)); check(Solution.enabled("receipt-renderer","v1","account-7",63)); check(Solution.enabled("receipt-renderer","v1","account-7",63));'), check('Every percentage for known cohort', 'for(int percent=0; percent<=100; percent++) check(Solution.enabled("receipt-renderer","v1","account-7",percent)==(percent>62));', true), check('Invalid targeting contract', 'reject(() -> Solution.enabled("receipt","v1","",50)); reject(() -> Solution.enabled("receipt","v1","a",-1)); reject(() -> Solution.enabled("receipt","v1","a",101)); reject(() -> Solution.enabled(null,"v1","a",0)); reject(() -> Solution.enabled("receipt",null,"a",100)); reject(() -> Solution.enabled("receipt","v1"," ",100));', true)],
    ['Validate the contract before calculating a bucket.', 'Handle 0 and 100 explicitly, then use floorMod so the bucket is nonnegative.'],
    'This is O(length of the three identifiers) and deterministic in this Java model. Production cohorts need a documented cross-SDK algorithm, trusted identity input, a versioned salt, audit evidence, and an explicit stale-provider policy. The resulting boolean must never authorize a protected resource.',
    'How would you preserve the chosen variant for a durable asynchronous command after the flag rule changes?'), version: 2 },
  challenge('window-rate-limiter', 'Enforce a rolling request limit', 'System components', 'Medium', 'java-rate-limiting',
    'Given nonnegative request times in ascending order, admit at most limit requests within (now-window, now]. Only admitted requests consume quota. Reject invalid limits, windows, and decreasing times. Return one boolean per request.',
    'static boolean[] admit(long[] times, int limit, long window)',
    `static boolean[] admit(long[] times, int limit, long window) {
    if (limit < 1 || window < 1) throw new IllegalArgumentException();
    Deque<Long> accepted = new ArrayDeque<>(); boolean[] result = new boolean[times.length];
    for (int i = 0; i < times.length; i++) {
      long now = times[i];
      if (now < 0 || (i > 0 && now < times[i-1])) throw new IllegalArgumentException();
      while (!accepted.isEmpty() && now - accepted.peekFirst() >= window) accepted.removeFirst();
      if (accepted.size() < limit) { accepted.addLast(now); result[i] = true; }
    }
    return result;
  }`,
    [check('Burst', 'check(Arrays.equals(Solution.admit(new long[]{0,0,0},2,10), new boolean[]{true,true,false}));'), check('Exact expiry', 'check(Arrays.equals(Solution.admit(new long[]{0,9,10,10},1,10), new boolean[]{true,false,true,false}));', true), check('Invalid time', 'reject(() -> Solution.admit(new long[]{2,1},1,10)); reject(() -> Solution.admit(new long[]{0},0,10));', true)],
    ['Retain admitted timestamps in a deque.', 'Expire timestamps whose age is at least the window before counting.'],
    'Each admitted timestamp enters and leaves the deque once: O(n) time and O(limit) space. A rejected request must not extend the window. This models one identity in one process; replicas need shared enforcement or an explicit overshoot budget.',
    'How would tenant quotas behave during a regional partition?'),
  challenge('cache-expiry', 'Expire a versioned cache entry', 'System components', 'Easy', 'caching-patterns-java',
    'Return the cached value only when now is before expiresAt and entryVersion is at least the required version floor. All times and versions are nonnegative. Null is a cache miss. Expiry is exclusive.',
    'static String read(String value, long entryVersion, long floor, long expiresAt, long now)',
    `static String read(String value, long entryVersion, long floor, long expiresAt, long now) {
    if (entryVersion < 0 || floor < 0 || expiresAt < 0 || now < 0) throw new IllegalArgumentException();
    return now < expiresAt && entryVersion >= floor ? value : null;
  }`,
    [check('Fresh hit', 'check("new".equals(Solution.read("new",3,2,100,99)));'), check('Expiry and stale fill', 'check(Solution.read("old",1,2,100,1)==null); check(Solution.read("v",2,2,100,100)==null);', true), check('Absent entry', 'check(Solution.read(null,0,0,100,0)==null); reject(() -> Solution.read("v",-1,0,10,0));', true)],
    ['Check freshness and version separately.', 'Keep the version floor even after evicting a value.'],
    'The predicate is O(1). A fresh TTL does not make an old version safe. The real cache must enforce the version comparison atomically with filling and keep the floor across invalidation races.',
    'Which values can safely be served stale during an outage?'),
  challenge('bounded-retry', 'Schedule a bounded retry', 'System components', 'Medium', 'java-background-jobs',
    'Attempts are numbered from 1. Retry only transient failures with a safe-to-repeat operation and attempt < maxAttempts. Delay is baseDelay doubled after each failed attempt, capped at maxDelay. Return -1 when no retry is permitted or the next due time is at/after deadline. Reject invalid inputs and arithmetic overflow.',
    'static long retryAt(long now, int attempt, int maxAttempts, long baseDelay, long maxDelay, long deadline, boolean transientFailure, boolean safe)',
    `static long retryAt(long now, int attempt, int maxAttempts, long baseDelay, long maxDelay, long deadline, boolean transientFailure, boolean safe) {
    if (now < 0 || attempt < 1 || maxAttempts < 1 || baseDelay < 1 || maxDelay < baseDelay || deadline < 0) throw new IllegalArgumentException();
    if (!transientFailure || !safe || attempt >= maxAttempts) return -1;
    long delay = baseDelay;
    for (int i=1; i<attempt && delay<maxDelay; i++) delay = delay > maxDelay/2 ? maxDelay : Math.min(maxDelay,delay*2);
    long due = Math.addExact(now, delay);
    return due < deadline ? due : -1;
  }`,
    [check('Backoff', 'check(Solution.retryAt(10,2,4,5,20,100,true,true)==20);'), check('Cap and budget', 'check(Solution.retryAt(0,5,8,5,20,100,true,true)==20); check(Solution.retryAt(0,1,3,5,20,5,true,true)==-1);', true), check('Unsafe and terminal', 'check(Solution.retryAt(0,1,3,5,20,100,true,false)==-1); check(Solution.retryAt(0,3,3,5,20,100,true,true)==-1); check(Solution.retryAt(0,1,3,5,20,100,false,true)==-1);', true)],
    ['Separate retry eligibility from delay calculation.', 'Saturate before doubling; check addition overflow separately.'],
    'The cap bounds the doubling loop to at most 63 iterations for long integers. Production retries also need jitter, stable idempotency keys, a single retry owner, and deadlines enforced by the remote client.',
    'What happens if a provider commits but loses its response?'),
  challenge('idempotent-consumer', 'Deduplicate a local event effect', 'System components', 'Medium', 'event-driven-java-reliability',
    'Implement synchronized apply(eventId, amount) on a running total. Return the total after applying a unique event. Repeating the same ID and amount returns the current total without another effect; changing its amount is an error. On overflow, neither the total nor the ID record may change. Blank IDs are invalid.',
    'synchronized long apply(String id, long amount)',
    `private long total;
  private final Map<String,Long> seen = new HashMap<>();
  synchronized long apply(String id, long amount) {
    if (id == null || id.isBlank()) throw new IllegalArgumentException();
    if (seen.containsKey(id)) {
      if (seen.get(id).longValue() != amount) throw new IllegalArgumentException();
      return total;
    }
    long next = Math.addExact(total, amount);
    seen.put(id,amount); total = next; return total;
  }`,
    [check('Apply and replay', 'Solution s=new Solution(); check(s.apply("a",10)==10); check(s.apply("a",10)==10); check(s.apply("b",-3)==7);'), check('Changed intent', 'Solution s=new Solution(); s.apply("a",10); reject(() -> s.apply("a",11)); check(s.apply("a",10)==10);', true), check('Overflow is atomic', 'Solution s=new Solution(); s.apply("a",Long.MAX_VALUE); try { s.apply("b",1); throw new AssertionError(); } catch(ArithmeticException expected) {} check(s.apply("b",0)==Long.MAX_VALUE);', true)],
    ['Store the original amount with each ID.', 'Calculate the next total before recording the event.'],
    'Synchronized protects the entire local state change, not just the collection. Lookup is expected O(1); memory grows with unique events. Restart loses this state: use one durable transaction and a retention contract in production.',
    'How would you deduplicate an effect owned by another service?'),
  challenge('pricing-policy', 'Compose an integer pricing policy', 'Object design', 'Easy', 'java-design-patterns-with-diagrams',
    'Implement quote(cents, policy) and a nested Policy interface with long apply(long cents). Reject negative input and negative policy output; reject null policy. Do not convert money to floating point. Delegate exactly once.',
    'static long quote(long cents, Policy policy)',
    `interface Policy { long apply(long cents); }
  static long quote(long cents, Policy policy) {
    Objects.requireNonNull(policy);
    if (cents < 0) throw new IllegalArgumentException();
    long quoted = policy.apply(cents);
    if (quoted < 0) throw new IllegalArgumentException();
    return quoted;
  }`,
    [check('Replace policy', 'check(Solution.quote(101, n -> n)==101); check(Solution.quote(101,n -> n-10)==91);'), check('Domain bounds', 'reject(() -> Solution.quote(-1,n -> n)); reject(() -> Solution.quote(10,n -> -1));', true), check('Single delegation', 'AtomicInteger calls=new AtomicInteger(); check(Solution.quote(0,n -> { calls.incrementAndGet(); return n; })==0); check(calls.get()==1);', true)],
    ['The policy varies; quote owns the common validation.', 'Use integer minor units and specify rounding inside each policy.'],
    'Strategy makes pricing replaceable without changing quote validation. For a single stable calculation, a direct function is simpler. Each policy must explicitly handle overflow and rounding for its own arithmetic.',
    'Where do currency, tax version, and rounding rules belong?'),
  challenge('notification-adapter', 'Adapt a notification provider result', 'Object design', 'Easy', 'java-design-patterns-with-diagrams',
    'Implement translate(status) returning ACCEPTED for 202, RETRYABLE for 429 or 503, REJECTED for 400/401/403, and UNKNOWN for every other status, including timeout sentinel -1. Declare the nested Result enum. This classifies results only; it does not authorize a retry.',
    'static Result translate(int status)',
    `enum Result { ACCEPTED, RETRYABLE, REJECTED, UNKNOWN }
  static Result translate(int status) {
    return switch(status) {
      case 202 -> Result.ACCEPTED;
      case 429,503 -> Result.RETRYABLE;
      case 400,401,403 -> Result.REJECTED;
      default -> Result.UNKNOWN;
    };
  }`,
    [check('Accepted and temporary', 'check(Solution.translate(202)==Solution.Result.ACCEPTED); check(Solution.translate(429)==Solution.Result.RETRYABLE);'), check('Timeout ambiguity', 'check(Solution.translate(-1)==Solution.Result.UNKNOWN); check(Solution.translate(599)==Solution.Result.UNKNOWN);', true), check('Permanent rejection', 'for(int status:new int[]{400,401,403}) check(Solution.translate(status)==Solution.Result.REJECTED);', true)],
    ['Map vendor vocabulary to domain vocabulary at one boundary.', 'Unknown is a first-class result, not success or failure.'],
    'The adapter preserves uncertainty and hides provider-specific numbers. Production needs an explicit provider contract: a retryable result still needs idempotency and a retry budget; accepted is not necessarily delivered.',
    'How would a second provider fit without leaking its status codes?'),
  challenge('order-transitions', 'Protect order lifecycle transitions', 'Object design', 'Medium', 'microservices-design-patterns',
    'Declare State NEW, RESERVED, PAID, SHIPPED, CANCELLED. Implement next(current,event): reserve, pay, ship, cancel. Cancel is allowed only from NEW or RESERVED. Every other state/event pair throws IllegalStateException. Null state or event is invalid. This API rejects duplicates; it does not deduplicate commands.',
    'static State next(State state, String event)',
    `enum State { NEW, RESERVED, PAID, SHIPPED, CANCELLED }
  static State next(State state, String event) {
    Objects.requireNonNull(state); Objects.requireNonNull(event);
    if (state==State.NEW && event.equals("reserve")) return State.RESERVED;
    if (state==State.RESERVED && event.equals("pay")) return State.PAID;
    if (state==State.PAID && event.equals("ship")) return State.SHIPPED;
    if ((state==State.NEW || state==State.RESERVED) && event.equals("cancel")) return State.CANCELLED;
    throw new IllegalStateException("illegal transition");
  }`,
    [check('Successful path', 'check(Solution.next(Solution.next(Solution.next(Solution.State.NEW,"reserve"),"pay"),"ship")==Solution.State.SHIPPED);'), check('No unpaid shipment', 'illegal(() -> Solution.next(Solution.State.RESERVED,"ship")); illegal(() -> Solution.next(Solution.State.PAID,"cancel"));', true), check('Terminal and duplicate', 'illegal(() -> Solution.next(Solution.State.CANCELLED,"reserve")); illegal(() -> Solution.next(Solution.State.RESERVED,"reserve"));', true)],
    ['Write the allowed transition table before implementing it.', 'Reject unspecified pairs instead of returning the old state.'],
    'Explicit state transitions expose illegal operations. For persisted orders, combine the transition with an optimistic version predicate so two concurrent commands cannot both update a stale state.',
    'How do command deduplication and optimistic locking interact?'),
  challenge('dependency-resolution', 'Resolve dependencies and reject cycles', 'Object design', 'Medium', 'java-design-patterns-with-diagrams',
    'Given a map of component to dependency names, return a dependencies-first order for a root. Each reachable component appears once. Preserve each dependency list order. Missing registrations and cycles throw IllegalArgumentException. Do not mutate the graph.',
    'static List<String> resolve(Map<String,List<String>> graph, String root)',
    `static List<String> resolve(Map<String,List<String>> graph, String root) {
    List<String> order=new ArrayList<>(); visit(graph,root,new HashSet<>(),new HashSet<>(),order); return order;
  }
  private static void visit(Map<String,List<String>> graph,String node,Set<String> active,Set<String> done,List<String> order) {
    if (done.contains(node)) return;
    if (!graph.containsKey(node) || !active.add(node)) throw new IllegalArgumentException("missing dependency or cycle");
    for(String dependency:graph.get(node)) visit(graph,dependency,active,done,order);
    active.remove(node); done.add(node); order.add(node);
  }`,
    [check('Shared dependency', 'check(Solution.resolve(Map.of("a",List.of("b","c"),"b",List.of("d"),"c",List.of("d"),"d",List.of()),"a").equals(List.of("d","b","c","a")));'), check('Cycle', 'reject(() -> Solution.resolve(Map.of("a",List.of("b"),"b",List.of("a")),"a"));', true), check('Missing registration', 'reject(() -> Solution.resolve(Map.of("a",List.of("missing")),"a"));', true)],
    ['Track nodes on the active path separately from completed nodes.', 'A shared completed dependency is not a cycle.'],
    'DFS costs O(V+E) time and O(V) state for the reachable graph. This models a construction plan rather than reflection or object creation. Deep graphs need an iterative traversal to avoid stack overflow.',
    'How do singleton scope and lifecycle cleanup change this plan?'),
  challenge('bounded-admission', 'Admit bounded concurrent work', 'Concurrency', 'Medium', 'java-background-jobs',
    'Provide a Solution(int capacity) constructor and synchronized boolean tryEnter(), synchronized void leave(). Track active slots. Reject capacity < 1 and leave when no slot is active. tryEnter returns false at capacity. This raw API requires exactly one leave per successful entry; a later exercise adds handles.',
    'synchronized boolean tryEnter()',
    `private final int capacity; private int active;
  Solution(int capacity) { if(capacity<1) throw new IllegalArgumentException(); this.capacity=capacity; }
  synchronized boolean tryEnter() { if(active==capacity) return false; active++; return true; }
  synchronized void leave() { if(active==0) throw new IllegalStateException(); active--; }`,
    [check('Capacity and release', 'Solution s=new Solution(2); check(s.tryEnter()); check(s.tryEnter()); check(!s.tryEnter()); s.leave(); check(s.tryEnter());'), check('Concurrent contention', 'Solution s=new Solution(1); AtomicInteger admitted=new AtomicInteger(); parallel(() -> { if(s.tryEnter()) admitted.incrementAndGet(); }); check(admitted.get()==1); s.leave();', true), check('Invalid release', 'Solution s=new Solution(1); illegal(s::leave); reject(() -> new Solution(0));', true)],
    ['The capacity check and increment must share one atomic boundary.', 'Hold admissions open until all contenders have attempted entry.'],
    'A synchronized constant-time critical section keeps active within [0,capacity]. This API cannot identify which caller owns a slot; handles are needed for duplicate callbacks. Limits remain process-local.',
    'How would you budget capacity across replicas and dependencies?'),
  challenge('duplicate-completion', 'Release a permit exactly once', 'Concurrency', 'Medium', 'java-background-jobs',
    'Provide Solution(Runnable release) and void close(). Invoke release exactly once across any number of concurrent close calls. Reject null callback. Mark closed before invoking the callback; even if it throws, later closes must not repeat it.',
    'void close()',
    `private final Runnable release; private final AtomicBoolean closed=new AtomicBoolean();
  Solution(Runnable release) { this.release=Objects.requireNonNull(release); }
  void close() { if(closed.compareAndSet(false,true)) release.run(); }`,
    [check('Duplicate callback', 'AtomicInteger n=new AtomicInteger(); Solution s=new Solution(n::incrementAndGet); s.close(); s.close(); check(n.get()==1);'), check('Concurrent completion', 'AtomicInteger n=new AtomicInteger(); Solution s=new Solution(n::incrementAndGet); parallel(s::close); check(n.get()==1);', true), check('Callback failure', 'AtomicInteger n=new AtomicInteger(); Solution s=new Solution(() -> { n.incrementAndGet(); throw new IllegalStateException(); }); illegal(s::close); s.close(); check(n.get()==1);', true)],
    ['A volatile boolean alone does not make check-then-set atomic.', 'Use one compare-and-set before calling the release callback.'],
    'CAS picks one release owner without holding a lock through arbitrary callback code. Production release callbacks should be simple and nonthrowing. Call close only after resource use has actually stopped.',
    'Why does cancelling a Future not prove that its worker released resources?'),
  challenge('connection-acquisition-budget', 'Budget a database connection checkout', 'System components', 'Easy', 'java-connection-pools',
    'Implement acquisitionTimeout(deadlineMillis, nowMillis, responseReserveMillis). Inputs are nonnegative monotonic-millis values. Return max(0, deadline-now-responseReserve) without overflow. A zero result means do not begin a pool wait. Reject a now value later than the deadline; a caller must not spend a fresh full timeout after its deadline has passed.',
    'static long acquisitionTimeout(long deadlineMillis, long nowMillis, long responseReserveMillis)',
    `static long acquisitionTimeout(long deadlineMillis, long nowMillis, long responseReserveMillis) {
    if (deadlineMillis < 0 || nowMillis < 0 || responseReserveMillis < 0 || nowMillis > deadlineMillis) throw new IllegalArgumentException();
    long remaining = deadlineMillis - nowMillis;
    return remaining <= responseReserveMillis ? 0 : remaining - responseReserveMillis;
  }`,
    [check('Reserve response time', 'check(Solution.acquisitionTimeout(500,100,80)==320);'), check('No wait at or inside reserve', 'check(Solution.acquisitionTimeout(500,420,80)==0); check(Solution.acquisitionTimeout(500,500,0)==0);', true), check('Invalid monotonic inputs', 'reject(() -> Solution.acquisitionTimeout(4,5,0)); reject(() -> Solution.acquisitionTimeout(-1,0,0));', true)],
    ['Calculate the remaining request budget first.', 'If the remaining time is no larger than the reserved response time, return zero before attempting checkout.'],
    'This O(1) boundary prevents a pool wait from outliving the caller budget. It does not cancel a driver already using a connection; the checkout owner must still commit, roll back, or close before returning it.',
    'How would you divide this one deadline between pool acquisition, statement execution, and response serialization?'),
  challenge('single-flight-cache', 'Coalesce concurrent cache misses', 'Concurrency', 'Hard', 'java-cache-stampede-control',
    'Implement CompletableFuture<String> load(String key, Supplier<String> loader, Executor executor). Concurrent callers for a key share one in-flight load. Return independent waiter futures: cancelling one must not cancel the shared load. Remove the entry after success, loader failure, or executor rejection. Do not retain completed values. Loaders return non-null values.',
    'CompletableFuture<String> load(String key, java.util.function.Supplier<String> loader, Executor executor)',
    `private final ConcurrentHashMap<String,CompletableFuture<String>> flights=new ConcurrentHashMap<>();
  CompletableFuture<String> load(String key, java.util.function.Supplier<String> loader, Executor executor) {
    Objects.requireNonNull(key); Objects.requireNonNull(loader); Objects.requireNonNull(executor);
    CompletableFuture<String> owner=new CompletableFuture<>();
    CompletableFuture<String> previous=flights.putIfAbsent(key,owner);
    if(previous!=null) return previous.thenApply(value -> value);
    try { executor.execute(() -> {
      try { String value=Objects.requireNonNull(loader.get()); flights.remove(key,owner); owner.complete(value); }
      catch(Throwable failure) { flights.remove(key,owner); owner.completeExceptionally(failure); }
    }); } catch(RuntimeException failure) { flights.remove(key,owner); owner.completeExceptionally(failure); }
    return owner.thenApply(value -> value);
  }`,
    [check('Shared load', 'Solution s=new Solution(); Queue<Runnable> q=new ArrayDeque<>(); AtomicInteger n=new AtomicInteger(); var a=s.load("k",() -> {n.incrementAndGet();return "v";},q::add); var b=s.load("k",() -> "wrong",q::add); check(q.size()==1); q.remove().run(); check(a.join().equals("v") && b.join().equals("v") && n.get()==1);'), check('Cancelled waiter', 'Solution s=new Solution(); Queue<Runnable> q=new ArrayDeque<>(); var a=s.load("k",() -> "v",q::add); var b=s.load("k",() -> "wrong",q::add); a.cancel(false); q.remove().run(); check(b.join().equals("v"));', true), check('Failure and rejection recovery', 'Solution s=new Solution(); var a=s.load("k",() -> {throw new IllegalStateException();},Runnable::run); check(a.isCompletedExceptionally()); var b=s.load("k",() -> "v",task -> {throw new RejectedExecutionException();}); check(b.isCompletedExceptionally()); check(s.load("k",() -> "recovered",Runnable::run).join().equals("recovered"));', true)],
    ['Publish a shared owner future atomically before scheduling.', 'Return dependent futures to waiters and clean up the owner before notifying callbacks.'],
    'putIfAbsent elects one owner per key. Removing before completion avoids a completed future being treated as a cached value and makes synchronous callbacks safe. Production needs bounds across distinct keys, timeouts, cache freshness, and observability.',
    'How would a maximum in-flight key limit behave under a cache stampede?'),
  challenge('graceful-shutdown', 'Preserve outcomes while draining', 'Concurrency', 'Easy', 'java-background-jobs',
    'Implement decide(effect, deadlineReached) with strings: NOT_DISPATCHED -> DEFERRED, CONFIRMED -> COMPLETE, UNKNOWN -> UNKNOWN, IN_FLIGHT -> DRAINING before the deadline and UNKNOWN after it. Reject unknown/null states. The owning worker must serialize dispatch with this decision.',
    'static String decide(String effect, boolean deadlineReached)',
    `static String decide(String effect, boolean deadlineReached) {
    if(effect==null) throw new IllegalArgumentException();
    return switch(effect) {
      case "NOT_DISPATCHED" -> "DEFERRED";
      case "CONFIRMED" -> "COMPLETE";
      case "UNKNOWN" -> "UNKNOWN";
      case "IN_FLIGHT" -> deadlineReached ? "UNKNOWN" : "DRAINING";
      default -> throw new IllegalArgumentException();
    };
  }`,
    [check('Unsent and confirmed', 'for(boolean expired:new boolean[]{false,true}) { check(Solution.decide("NOT_DISPATCHED",expired).equals("DEFERRED")); check(Solution.decide("CONFIRMED",expired).equals("COMPLETE")); }'), check('Dispatched is never deferred', 'check(Solution.decide("IN_FLIGHT",false).equals("DRAINING")); check(Solution.decide("IN_FLIGHT",true).equals("UNKNOWN"));', true), check('Ambiguity survives drain', 'for(boolean expired:new boolean[]{false,true}) check(Solution.decide("UNKNOWN",expired).equals("UNKNOWN")); reject(() -> Solution.decide("typo",false));', true)],
    ['Completion, dispatch, and deadline are different facts.', 'A shutdown deadline cannot undo a remote effect.'],
    'This pure decision table is O(1). A production worker stops new claims, retains the original operation key, and persists reconciliation state. It must still coordinate concurrent dispatch and enforce a bounded grace period.',
    'What does the replacement worker query after the old worker disappears?'),
  challenge('allocate-minor-units', 'Allocate indivisible minor units', 'System components', 'Medium', 'java-money-production',
    'Given a nonnegative total and a nonempty array of positive weights, return a share per weight using largest remainder. Compute each exact share as total * weight / sum(weights), take its floor, then distribute leftover minor units to larger remainders; ties go to lower input index. Preserve the total exactly, reject invalid input, and avoid overflow. This models one documented residual policy, not tax or settlement law.',
    'static long[] allocate(long total, int[] weights)',
    `static long[] allocate(long total, int[] weights) {
    if (total < 0 || weights == null || weights.length == 0) throw new IllegalArgumentException();
    java.math.BigInteger sum = java.math.BigInteger.ZERO;
    for (int weight : weights) { if (weight <= 0) throw new IllegalArgumentException(); sum = sum.add(java.math.BigInteger.valueOf(weight)); }
    long[] shares = new long[weights.length]; java.math.BigInteger[] remainders = new java.math.BigInteger[weights.length]; long assigned = 0;
    for (int i = 0; i < weights.length; i++) { java.math.BigInteger[] qr = java.math.BigInteger.valueOf(total).multiply(java.math.BigInteger.valueOf(weights[i])).divideAndRemainder(sum); shares[i] = qr[0].longValueExact(); remainders[i] = qr[1]; assigned = Math.addExact(assigned, shares[i]); }
    Integer[] order = new Integer[weights.length]; for (int i = 0; i < order.length; i++) order[i] = i;
    Arrays.sort(order, (a, b) -> { int compared = remainders[b].compareTo(remainders[a]); return compared != 0 ? compared : Integer.compare(a, b); });
    for (long extra = total - assigned, i = 0; i < extra; i++) shares[order[(int) i]] = Math.addExact(shares[order[(int) i]], 1);
    return shares;
  }`,
    [check('Equal split retains a deterministic remainder', 'check(Arrays.equals(Solution.allocate(5,new int[]{1,1,1}),new long[]{2,2,1}));'), check('Largest fractional remainder wins', 'check(Arrays.equals(Solution.allocate(7,new int[]{1,2}),new long[]{2,5})); check(Arrays.equals(Solution.allocate(1,new int[]{1,1}),new long[]{1,0}));', true), check('Exact total and invalid contract', 'long[] shares=Solution.allocate(Long.MAX_VALUE,new int[]{1,1}); check(Math.addExact(shares[0],shares[1])==Long.MAX_VALUE); reject(() -> Solution.allocate(-1,new int[]{1})); reject(() -> Solution.allocate(1,new int[]{1,0})); reject(() -> Solution.allocate(1,new int[]{}));', true)],
    ['Calculate with BigInteger so total times weight cannot overflow.', 'Sort remainders descending and use the original index only to break equal remainders.'],
    'Largest remainder preserves the total exactly and is deterministic with the stated index tie-break. It is O(n log n) because of sorting. Production financial systems must retain policy version, currency metadata, tax basis, and any legally required allocation rule with the posting.',
    'How would you retain the original allocation after a rate or rounding-policy change?'),
  challenge('monotonic-deadline-budget', 'Spend a monotonic deadline budget', 'System components', 'Easy', 'java-time-production',
    'Given normalized nonnegative monotonic start, timeout, and now values in nanoseconds, return remaining budget: max(0, timeout - (now - start)). Reject a now value before start. Do not overflow. These are bounded teaching counters, not raw System.nanoTime readings, which may be negative or wrap; see the lesson for that separate contract. This calculation does not decide the outcome of a remote write.',
    'static long remaining(long start, long timeout, long now)',
    `static long remaining(long start, long timeout, long now) {
    if (start < 0 || timeout < 0 || now < start) throw new IllegalArgumentException();
    long elapsed = now - start;
    return elapsed >= timeout ? 0 : timeout - elapsed;
  }`,
    [check('Partially spent budget', 'check(Solution.remaining(100,50,120)==30);'), check('Exact expiry and a large safe value', 'check(Solution.remaining(100,50,150)==0); check(Solution.remaining(0,Long.MAX_VALUE,0)==Long.MAX_VALUE);', true), check('Invalid temporal ordering', 'reject(() -> Solution.remaining(5,1,4)); reject(() -> Solution.remaining(-1,1,1)); reject(() -> Solution.remaining(1,-1,1));', true)],
    ['Validate the monotonic ordering before subtracting.', 'Compare elapsed with timeout before subtracting elapsed from it.'],
    'The calculation is O(1) and uses ordered subtraction so it cannot overflow for valid nonnegative monotonic readings. A production caller must share one original deadline with all retries and reconcile a write whose response is lost.',
    'How would you allocate this remaining budget between queueing, connection setup, response handling, and a retry?'),
  challenge('webhook-version-gate', 'Apply only a newer webhook version', 'System components', 'Easy', 'java-webhooks-production',
    'Given nonnegative current and incoming business versions, return true only when incoming is strictly newer. Equal versions are duplicates or conflicts that need payload evidence outside this pure gate; older versions must never regress state. Reject negative values.',
    'static boolean canApply(long currentVersion, long incomingVersion)',
    `static boolean canApply(long currentVersion, long incomingVersion) {
    if (currentVersion < 0 || incomingVersion < 0) throw new IllegalArgumentException();
    return incomingVersion > currentVersion;
  }`,
    [check('Newer event advances state', 'check(Solution.canApply(4,5));'), check('Equal and older events cannot regress state', 'check(!Solution.canApply(5,5)); check(!Solution.canApply(5,4));', true), check('Invalid version is rejected', 'reject(() -> Solution.canApply(-1,0)); reject(() -> Solution.canApply(0,-1));', true)],
    ['Compare versions; delivery receipt time is not business order.', 'Use a strict greater-than check: equal needs a separate same-payload or conflict rule.'],
    'This is an O(1) local decision. A production consumer must make the version predicate and state update one durable transaction, retain delivery IDs separately, and recover missing versions through the provider contract.',
    'How would you distinguish an equal-version duplicate from an equal-version conflicting payload?'),
  challenge('idempotent-command-claim', 'Claim one command intent', 'System components', 'Medium', 'java-idempotent-commands',
    'Implement synchronized claim(key, fingerprint). Return true when a nonblank key is first claimed. Return false for a matching replay. Reject blank values and a changed fingerprint for an existing key. A rejected conflict must preserve the original mapping. This is a local teaching model; production needs a durable atomic claim scoped to the authorized caller.',
    'synchronized boolean claim(String key, String fingerprint)',
    `private final Map<String,String> claims = new HashMap<>();
  synchronized boolean claim(String key, String fingerprint) {
    if (key == null || key.isBlank() || fingerprint == null || fingerprint.isBlank()) throw new IllegalArgumentException();
    String previous = claims.putIfAbsent(key, fingerprint);
    if (previous != null && !previous.equals(fingerprint)) throw new IllegalStateException("conflict");
    return previous == null;
  }`,
    [check('First claim and matching replay', 'Solution s=new Solution(); check(s.claim("tenant-a:key-1","order-9|1250|USD")); check(!s.claim("tenant-a:key-1","order-9|1250|USD"));'), check('Changed intent conflicts without replacement', 'Solution s=new Solution(); s.claim("tenant-a:key-1","order-9|1250|USD"); illegal(() -> s.claim("tenant-a:key-1","order-9|1300|USD")); check(!s.claim("tenant-a:key-1","order-9|1250|USD"));', true), check('Blank contract and independent keys', 'Solution s=new Solution(); reject(() -> s.claim(" ","x")); reject(() -> s.claim("a"," ")); check(s.claim("tenant-a:key-2","order-9|1300|USD"));', true)],
    ['Validate both identity fields before accessing shared state.', 'Store the first fingerprint and compare it on every replay; do not overwrite it.'],
    'The synchronized method makes lookup and first insertion one local transition, with expected O(1) map operations. It deliberately does not model tenant authorization, restart, provider dispatch, leases, or durable result retention; those require an atomic database/provider contract.',
    'How would you turn this local claim into a fenced, durable operation record that can safely reconcile a lost provider response?'),
  challenge('outbox-acknowledgement', 'Acknowledge an outbox publish safely', 'System components', 'Easy', 'java-transactional-outbox',
    'Given whether a broker send started, whether its acknowledgement is known, and whether the relay still owns its fencing token, return PENDING when no send started, ACKNOWLEDGED only for a known acknowledgement by the current owner, and UNKNOWN otherwise. Reject null inputs. This decision does not prove consumer completion; it preserves ambiguity for reconciliation.',
    'static String decide(Boolean sent, Boolean acknowledged, Boolean ownerCurrent)',
    `static String decide(Boolean sent, Boolean acknowledged, Boolean ownerCurrent) {
    if (sent == null || acknowledged == null || ownerCurrent == null) throw new IllegalArgumentException();
    if (!sent) return "PENDING";
    return acknowledged && ownerCurrent ? "ACKNOWLEDGED" : "UNKNOWN";
  }`,
    [check('No send is still pending', 'check(Solution.decide(false,false,false).equals("PENDING"));'), check('Only the current owner may acknowledge', 'check(Solution.decide(true,true,true).equals("ACKNOWLEDGED")); check(Solution.decide(true,true,false).equals("UNKNOWN"));', true), check('Response loss and invalid input preserve ambiguity', 'check(Solution.decide(true,false,true).equals("UNKNOWN")); reject(() -> Solution.decide(null,false,false));', true)],
    ['Separate whether send started from whether its acknowledgement is known.', 'A stale owner cannot turn a known broker response into the current local acknowledgement.'],
    'This O(1) table intentionally prefers UNKNOWN whenever evidence or ownership is incomplete. A real relay persists this transition with a database fencing check and reuses the immutable event identity on retry; an acknowledged broker send still does not prove a consumer effect.',
    'How would the consumer atomically store its deduplication marker with the local business effect?'),
  challenge('cursor-boundary', 'Continue after a stable cursor boundary', 'System components', 'Easy', 'java-cursor-pagination',
    'Given nonnegative candidate and cursor timestamps and positive IDs, return true only when the candidate is strictly after the cursor in ascending (timestamp, ID) order. Same timestamp uses ID as the tie-breaker. Reject invalid inputs. This pure predicate models a query boundary, not cursor signing, authorization, snapshot retention, or SQL execution.',
    'static boolean after(long candidateTime, long candidateId, long cursorTime, long cursorId)',
    `static boolean after(long candidateTime, long candidateId, long cursorTime, long cursorId) {
    if (candidateTime < 0 || cursorTime < 0 || candidateId < 1 || cursorId < 1) throw new IllegalArgumentException();
    return candidateTime > cursorTime || (candidateTime == cursorTime && candidateId > cursorId);
  }`,
    [check('Later timestamp continues', 'check(Solution.after(11,1,10,99));'), check('Tie requires a strictly later ID', 'check(Solution.after(10,8,10,7)); check(!Solution.after(10,7,10,7)); check(!Solution.after(10,6,10,7));', true), check('Earlier and invalid values cannot continue', 'check(!Solution.after(9,999,10,1)); reject(() -> Solution.after(-1,1,0,1)); reject(() -> Solution.after(0,0,0,1)); reject(() -> Solution.after(0,1,0,0));', true)],
    ['Compare timestamps first; use the ID only when timestamps tie.', 'The predicate must be strict or the boundary row repeats on the next page.'],
    'This is O(1) and mirrors the ascending keyset WHERE predicate for one immutable total order. Production must use the same ORDER BY and database index, bind the cursor to the authorized query scope, cap page size, and explicitly define snapshot or best-effort behavior under inserts, deletes, and cursor expiry.',
    'How would descending (created_at, id) change both comparisons, and what cursor-version policy would make a sort migration safe?'),
  challenge('retry-deadline', 'Spend a retry deadline safely', 'System components', 'Easy', 'java-retry-budgets',
    'Given a nonnegative monotonic deadline and current time, return the remaining time, clamped at zero. Reject negative values. This pure helper does not cancel a client, choose a retry policy, or prove a remote write did not occur; its purpose is to stop an attempt from receiving more time than the caller has left.',
    'static long remaining(long deadlineNanos, long nowNanos)',
    `static long remaining(long deadlineNanos, long nowNanos) {
    if (deadlineNanos < 0 || nowNanos < 0) throw new IllegalArgumentException();
    return Math.max(0, deadlineNanos - nowNanos);
  }`,
    [check('Time remains before the deadline', 'check(Solution.remaining(100,20)==80);'), check('Exact and past boundaries clamp to zero', 'check(Solution.remaining(20,20)==0); check(Solution.remaining(20,21)==0);', true), check('Invalid clock values are rejected', 'reject(() -> Solution.remaining(-1,0)); reject(() -> Solution.remaining(0,-1));', true)],
    ['A deadline is an absolute monotonic timestamp; subtract the current monotonic timestamp.', 'Clamp expired time to zero so callers cannot schedule another attempt.'],
    'This is O(1) and intentionally models only deadline accounting. A production retry owner also needs one shared attempt budget, capped jitter, cancellation propagation, safe failure classification, and a durable idempotency/reconciliation path for an UNKNOWN side effect.',
    'How would you allocate the remaining time between connection, request, response, and cleanup without exceeding the caller deadline?'),
  challenge('merge-subtitle', 'Merge a concurrent subtitle edit', 'System components', 'Easy', 'java-conditional-writes',
    'Given the original subtitle, the local draft, and the latest stored subtitle, return the one changed value if only one side edited it. Return the common value if both sides agree. Return Optional.empty() if both changed the original to distinct values. Values are case-sensitive. A clear is represented by the empty string and can be a successful merge. Reject null in any role.',
    'static Optional<String> merge(String original, String draft, String latest)',
    `static Optional<String> merge(String original, String draft, String latest) {
    if (original == null || draft == null || latest == null) {
      throw new IllegalArgumentException("Subtitle values must be non-null");
    }
    if (draft.equals(original)) return Optional.of(latest);
    if (latest.equals(original) || draft.equals(latest)) return Optional.of(draft);
    return Optional.empty();
  }`,
    [
      check('One-sided edit and matching changes merge', 'check(Solution.merge("Draft","Finance","Draft").equals(Optional.of("Finance"))); check(Solution.merge("Draft","Draft","Support").equals(Optional.of("Support"))); check(Solution.merge("Draft","Final","Final").equals(Optional.of("Final")));'),
      check('A clear differs from a conflicting edit', 'check(Solution.merge("Draft","","Draft").equals(Optional.of(""))); check(Solution.merge("Draft","Draft","").equals(Optional.of(""))); check(Solution.merge("","","").equals(Optional.of(""))); check(Solution.merge("Draft","","Support").isEmpty()); check(Solution.merge("Draft","Final","final").isEmpty());', true),
      check('Null cannot stand for a clear', 'reject(() -> Solution.merge(null,"","")); reject(() -> Solution.merge("",null,"")); reject(() -> Solution.merge("","",null));', true),
    ],
    ['If the draft equals the original, apply the latest value.', 'Check the symmetric case and identical edits before reporting a conflict. A present empty string represents a clear.'],
    'The merge keeps a constant amount of extra state. String comparisons take time proportional to the text compared. Keep the base beside the draft so you can distinguish two divergent edits from one change. A real editor validates the merged document as a whole and saves against the latest fetched ETag.',
    'What should the editor retain and display if the reviewed merge gets another 412 before it can be saved?'),
  challenge('roster-coverage-floor', 'Protect the minimum active roster', 'System components', 'Easy', 'java-postgres-write-skew',
    'Given a stable boolean array for one team, the index of an operator, and a positive minimum active count, return true only if the operator is currently active and removing that operator leaves at least the minimum active. Leave the input unchanged. Throw IllegalArgumentException for a null array, an index outside the array, or a nonpositive minimum. A minimum greater than the roster size is valid and makes every departure ineligible. For [true, true, false], index 0 can leave when the minimum is 1 and must stay when it is 2.',
    'static boolean canLeave(boolean[] active, int operatorIndex, int minimumActive)',
    `static boolean canLeave(boolean[] active, int operatorIndex, int minimumActive) {
    if (active == null || operatorIndex < 0 || operatorIndex >= active.length
        || minimumActive < 1) {
      throw new IllegalArgumentException("Invalid roster, operator or minimum");
    }
    if (!active[operatorIndex]) return false;
    int remaining = 0;
    for (int i = 0; i < active.length; i++) {
      if (i != operatorIndex && active[i]) remaining++;
    }
    return remaining >= minimumActive;
  }`,
    [
      check('A departure at the exact boundary', 'boolean[] active = {true, true, false}; check(Solution.canLeave(active, 0, 1)); check(!Solution.canLeave(active, 0, 2)); check(Arrays.equals(active, new boolean[]{true,true,false}));'),
      check('Inactive target and infeasible floors', 'check(!Solution.canLeave(new boolean[]{true,true,false},2,1)); check(!Solution.canLeave(new boolean[]{true},0,1)); check(!Solution.canLeave(new boolean[]{true,true},1,Integer.MAX_VALUE)); check(!Solution.canLeave(new boolean[]{false},0,1));', true),
      check('Invalid snapshot, index and minimum', 'reject(() -> Solution.canLeave(null,0,1)); reject(() -> Solution.canLeave(new boolean[0],0,1)); reject(() -> Solution.canLeave(new boolean[]{true},-1,1)); reject(() -> Solution.canLeave(new boolean[]{true},1,1)); reject(() -> Solution.canLeave(new boolean[]{false},0,0));', true),
    ],
    ['Check membership and the requested minimum before evaluating coverage.', 'Count only the other active operators and accept equality with the minimum.'],
    'This check uses linear time in roster size and constant extra space. The caller must supply a stable snapshot. To apply the decision safely, read and change the roster under one team guard or use one Serializable transaction. A denormalized active count can make the decision cheaper but every membership change must then update the count atomically.',
    'How would you move an operator between teams while preserving both teams’ coverage and acquiring locks in a consistent order?'),
  challenge('profile-read-floor', 'Check a profile read against its version floor', 'System components', 'Easy', 'java-read-your-writes',
    'Return true if a read belongs to the requested scope and its revision is at least the required floor. A scope identifies one tenant, profile and incarnation and is compared as an opaque string. Both scopes must be nonblank. The floor must be positive. Observed revision -1 means an unversioned miss, which never qualifies. All other observed revisions must be positive. Throw IllegalArgumentException on invalid input even if scopes differ.',
    'static boolean qualifies(String expectedScope, long floor, String observedScope, long revision)',
    `static boolean qualifies(String expectedScope, long floor, String observedScope, long revision) {
    if (expectedScope == null || expectedScope.isBlank() || floor < 1
        || observedScope == null || observedScope.isBlank()
        || (revision != -1 && revision < 1)) {
      throw new IllegalArgumentException("Invalid scope or revision");
    }
    return expectedScope.equals(observedScope) && revision >= floor;
  }`,
    [
      check('Exact floor and newer reads qualify', 'check(Solution.qualifies("store/a",8,"store/a",8)); check(Solution.qualifies("store/a",8,new String("store/a"),9));'),
      check('Lag, bare miss and newer revision in another scope', 'check(!Solution.qualifies("store/a",8,"store/a",7)); check(!Solution.qualifies("store/a",8,"store/a",-1)); check(!Solution.qualifies("store/a",8,"store/b",100)); check(Solution.qualifies("store/a",Long.MAX_VALUE,"store/a",Long.MAX_VALUE));', true),
      check('Invalid floors, revisions and scope keys', 'reject(() -> Solution.qualifies(null,1,"a",1)); reject(() -> Solution.qualifies("",1,"a",1)); reject(() -> Solution.qualifies("a",0,"a",1)); reject(() -> Solution.qualifies("a",1,null,1)); reject(() -> Solution.qualifies("a",1," ",1)); reject(() -> Solution.qualifies("a",1,"b",0)); reject(() -> Solution.qualifies("a",1,"a",-2));', true),
    ],
    ['Validate both inputs before comparing their scopes.', 'Compare scope values with equals and use an inclusive numeric comparison. The -1 sentinel cannot meet a positive floor.'],
    'This check uses constant auxiliary space and compares scope text in time proportional to its length. Same-scope comparison avoids cross-tenant or cross-incarnation mistakes. An inclusive floor accepts fresher state, including a versioned deletion. Keeping a projection fast may shift lagging traffic onto the authoritative store, so protect that path with a deadline and capacity limit.',
    'How would you combine this per-row check with a progress marker for a search result that may omit the row entirely?'),
  challenge('kafka-offset-prefix', 'Find the safe Kafka restart offset', 'System components', 'Easy', 'java-kafka-offset-commits',
    'Given one partition’s delivered offsets, matching durable flags and a nonnegative saved batch end, return the first delivered offset whose flag is false. If all flags are true or the input is empty, return the supplied end. For an empty batch the caller passes its previous safe position. Reject null arrays, unequal lengths, negative offsets, duplicates, descending offsets, and offsets at or above the end. Validate the entire input even when the first record is unfinished.',
    'static long restartAt(long[] offsets, boolean[] durable, long batchEnd)',
    `static long restartAt(long[] offsets, boolean[] durable, long batchEnd) {
    if (offsets == null || durable == null || offsets.length != durable.length || batchEnd < 0) {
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
  }`,
    [
      check('Sparse offsets and out-of-order work', 'check(Solution.restartAt(new long[]{40,44,47},new boolean[]{false,true,true},50)==40); check(Solution.restartAt(new long[]{40,44,47},new boolean[]{true,false,true},50)==44); check(Solution.restartAt(new long[]{40,44,47},new boolean[]{true,true,true},50)==50);'),
      check('Empty and maximum position', 'check(Solution.restartAt(new long[0],new boolean[0],0)==0); check(Solution.restartAt(new long[]{Long.MAX_VALUE-1},new boolean[]{true},Long.MAX_VALUE)==Long.MAX_VALUE);', true),
      check('Reject malformed tails, bounds and shape', 'reject(() -> Solution.restartAt(new long[]{2,2},new boolean[2],4)); reject(() -> Solution.restartAt(new long[]{2,1},new boolean[2],4)); reject(() -> Solution.restartAt(new long[]{2,4},new boolean[2],4)); reject(() -> Solution.restartAt(new long[]{-1},new boolean[1],4)); reject(() -> Solution.restartAt(null,new boolean[0],0)); reject(() -> Solution.restartAt(new long[0],null,0)); reject(() -> Solution.restartAt(new long[1],new boolean[0],4)); reject(() -> Solution.restartAt(new long[0],new boolean[0],-1));', true),
    ],
    ['Walk the delivered offsets in delivery order. A numeric gap may contain no record this consumer received.', 'Remember the first unfinished offset and scan the remaining input to validate it. Use the saved end when every flag is true.'],
    'A full pass takes O(n) time and constant auxiliary space. Repeatedly scanning the batch per completion costs more, so a long-running tracker can retain a head index and move it as gaps close. Either design needs a separate budget for unfinished work, a current assignment and durable evidence of completion.',
    'If a revoked worker completes offset 40 while its replacement is also processing 40, what evidence would let the replacement mark its own record durable?'),
  challenge('event-window-cutoff', 'Close an event-time window at its cutoff', 'System components', 'Easy', 'java-event-time-windows',
    'Given a frontier, positive exclusive window end and nonnegative grace in milliseconds, return true when the frontier has reached end plus grace. Frontier -1 means progress is unknown. Reject a frontier below -1, a nonpositive end or a negative grace with IllegalArgumentException. Reject an unrepresentable cutoff with ArithmeticException, even when the frontier is unknown.',
    'static boolean isClosed(long frontier, long endExclusive, long graceMillis)',
    `static boolean isClosed(long frontier, long endExclusive, long graceMillis) {
    if (frontier < -1 || endExclusive <= 0 || graceMillis < 0) {
      throw new IllegalArgumentException("Invalid window cutoff");
    }
    return frontier >= Math.addExact(endExclusive, graceMillis);
  }`,
    [
      check('The cutoff itself closes the window', 'check(!Solution.isClosed(11999,10000,2000)); check(Solution.isClosed(12000,10000,2000)); check(Solution.isClosed(12001,10000,2000));'),
      check('Unknown progress, zero grace and maximum boundary', 'check(!Solution.isClosed(-1,10,0)); check(!Solution.isClosed(9,10,0)); check(Solution.isClosed(10,10,0)); check(Solution.isClosed(Long.MAX_VALUE,Long.MAX_VALUE - 1,1));', true),
      check('Reject invalid inputs and overflow', 'reject(() -> Solution.isClosed(-2,10,0)); reject(() -> Solution.isClosed(0,0,0)); reject(() -> Solution.isClosed(0,1,-1)); try { Solution.isClosed(-1, Long.MAX_VALUE,1); throw new AssertionError("Expected overflow"); } catch (ArithmeticException expected) { check(true); }', true),
    ],
    ['Compare event-time progress to the close threshold. Wall-clock time is irrelevant to this predicate.', 'The cutoff is inclusive. Use checked addition before comparing, even when the frontier is unknown.'],
    'The check takes constant time and space. Final-only results trade publication latency and retained state for simpler downstream consumption. The owner still needs a policy for stalled progress and events arriving after the cutoff.',
    'How would you change the output contract to emit at the window end, allow corrections during grace, and prevent a replay from applying a correction twice?'),
];

// Supply declared collaborator types in starters while leaving the behavior unimplemented.
for (const c of BUILD_CHALLENGES) {
  const support = {
    'pricing-policy': 'interface Policy { long apply(long cents); }',
    'notification-adapter': 'enum Result { ACCEPTED, RETRYABLE, REJECTED, UNKNOWN }',
    'order-transitions': 'enum State { NEW, RESERVED, PAID, SHIPPED, CANCELLED }',
    'bounded-admission': 'Solution(int capacity) { }\n  void leave() { throw new UnsupportedOperationException("Implement leave"); }',
    'duplicate-completion': 'Solution(Runnable release) { }',
  }[c.id];
  if (support) c.starter = c.starter.replace('class Solution {', `class Solution {\n  ${support}`);
}
export const CHALLENGE_CODE_LIMIT = 12000;
export const CHALLENGE_STORAGE_KEY = 'interviewiq.buildChallenges.v1';
export function findChallenge(id) { return BUILD_CHALLENGES.find(c => c.id === id); }
export function referenceSource(c) { return `import java.util.*;\nimport java.util.concurrent.*;\nimport java.util.concurrent.atomic.*;\nclass Solution {\n  ${c.solution}\n}\n`; }
export function exerciseSource(c, source, mode = 'all') {
  if (typeof source !== 'string' || source.length > CHALLENGE_CODE_LIMIT || !['all', 'basic'].includes(mode)) throw new Error('Invalid exercise source or mode');
  const cases = c.cases.filter(t => mode === 'all' || !t.failure);
  const imports = source.match(/^\s*import\s+[^;]+;/gm) || [];
  const body = source.replace(/^\s*import\s+[^;]+;/gm, '');
  return `${imports.join('\n')}\nimport java.util.*;\nimport java.util.concurrent.*;\nimport java.util.concurrent.atomic.*;\npublic class Main {
  static void check(boolean ok) { if(!ok) throw new AssertionError("contract failed"); }
  static void reject(Runnable r) { try { r.run(); throw new AssertionError("invalid input accepted"); } catch(IllegalArgumentException expected) {} }
  static void illegal(Runnable r) { try { r.run(); throw new AssertionError("illegal action accepted"); } catch(IllegalStateException expected) {} }
  static void parallel(Runnable work) throws Exception {
    ExecutorService pool=Executors.newFixedThreadPool(4); CountDownLatch start=new CountDownLatch(1);
    try { List<Future<?>> tasks=new ArrayList<>(); for(int i=0;i<4;i++) tasks.add(pool.submit(() -> { start.await(); work.run(); return null; }));
      start.countDown(); for(Future<?> task:tasks) task.get(3,TimeUnit.SECONDS);
    } finally { pool.shutdownNow(); }
  }
  public static void main(String[] args) throws Exception {
    ${cases.map((t,i) => `{ // ${t.name}\n      ${t.code}\n      System.out.println("PASS ${i + 1}: ${t.name}");\n    }`).join('\n    ')}
    System.out.println("CHECKS PASSED: ${c.id} v${c.version} ${mode}");
  }
}
${body}`;
}
export function normalizeChallengeProgress(value) {
  const result = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const c of BUILD_CHALLENGES) {
    const item = value[c.id];
    const priorRolloutChecks = c.id === 'stable-feature-rollout' && c.version === 2 && item?.version === 1;
    if (!item || (!priorRolloutChecks && item.version !== c.version) || typeof item.code !== 'string' || item.code.length > CHALLENGE_CODE_LIMIT) continue;
    result[c.id] = { version: c.version, code: item.code, notes: typeof item.notes === 'string' ? item.notes.slice(0,4000) : '',
      testedSource: !priorRolloutChecks && item.testedSource === item.code ? item.code : null,
      evidence: !priorRolloutChecks && ['local', 'runner'].includes(item.evidence) && item.testedSource === item.code ? item.evidence : null };
  }
  return result;
}
export function challengeReviewQuestion(c) {
  return `Review this Java 17 practice implementation of ${c.title}. Contract: ${c.contract}\nDiscuss correctness, failure boundaries, complexity, ownership, and production limitations. Do not claim to have executed code. Tests and AI review are separate. Follow-up: ${c.followUp}`;
}
