# Set 42 — Java NIO under partial progress

26 November 2026 · S42-Q01–S42-Q12

Assume Java 21 and plain TCP unless stated otherwise. TCP provides an ordered stream of bytes. A frame is an application-defined message within that stream. For the selector questions, assume one event-loop thread owns channel registrations and connection state. These original examples are protocol and algorithm sketches. Practise each answer aloud, then explain how you would verify it.

**1. A read loop loses the first two bytes of a split header. Which buffer transition preserves them?**

**Say aloud:** “A byte buffer has a position for the next operation and a limit that bounds it. After the channel writes bytes into the buffer, I flip it so the parser can read just those bytes. If the parser needs a four-byte header but finds only two, it leaves both unconsumed and calls compact. Compact moves the unread bytes to the beginning and puts the write position after them. The next channel read appends there. Clear would make the whole capacity available for the next write and could overwrite the partial header. Compaction can copy data, so I keep only the unread suffix and ensure the buffer can make progress. I would test every split of a short header and inspect the decoded bytes.”

**Example:**

```text
Capacity 8, channel received 01 02 → position 2, limit 8
flip → position 0, limit 2
Parser waits for four bytes; compact → position 2, limit 8
Next read appends 03 04 at offsets 2 and 3.
```

**Deep dive / verification:** If a parser consumes tentative fields, restore the position to the first byte it still needs before compacting, or store those fields in explicit parser state. A full buffer with zero consumption cannot accept new bytes. Change parser state, grow within a validated bound, or reject the frame.

**Follow-ups:** When is clear safe? Once every byte in the prior readable region has been consumed or deliberately discarded. Clear resets cursor state and does not erase the bytes.

**Primary references:** [Java 21 Buffer transitions](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/Buffer.html) and [ByteBuffer.compact](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/ByteBuffer.html#compact()).

---

**2. The parent buffer switches to little-endian, but an existing IntBuffer still decodes the old value. Why?**

**Say aloud:** “Byte order is the order in which a multi-byte number stores its most and least significant bytes. A Java byte buffer starts with big-endian order. When I create an integer view with asIntBuffer, it takes the byte buffer’s order at creation. Changing the parent’s order later affects future primitive reads on the parent and future views. The existing view keeps its interpretation. I would set the order specified by the wire format on the actual byte buffer before creating the view, then verify it using an asymmetric test value with known bytes. An integer view avoids copying the raw data. It also has its own cursor and shares the underlying bytes, so I would give the payload a clear owner while decoding.”

**Example:**

```text
Bytes: 01 02 03 04, viewed as unsigned hexadecimal for display.
View created before switching to little-endian → 0x01020304.
View created after switching, at the same byte position → 0x04030201.
```

**Deep dive / verification:** The view begins at the parent’s current position and counts complete four-byte elements within its remaining bytes. Decide whether a trailing partial integer is valid before reading through the view. Test an offset into the input and a leftover byte, as well as both byte orders.

**Follow-ups:** Can a slice inherit the configured order? Java 21 specifies big-endian order for a new ByteBuffer slice. Set the protocol’s order on that slice before primitive reads or creating its typed view.

**Primary reference:** [Java 21 ByteBuffer binary data, slice, and typed views](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/ByteBuffer.html).

---

**3. A client finishes sending and waits for a reply. Why should the server distinguish zero from end-of-stream?**

**Say aloud:** “On a nonblocking SocketChannel, a positive read gives me bytes to parse. With space in my buffer, zero means this call made no progress, so I wait for readiness again. Minus one means the input stream has ended. TCP supports a half-close, where a peer finishes writing while it can still receive my response. For this protocol I validate that input ended at a legal boundary, stop reading, and drain pending replies before closing the connection. If the client ends in the middle of a frame, that is a truncated request. I keep a deadline for sending the final response so a client that stops reading cannot retain a connection forever. I would test this with a client calling shutdownOutput before reading.”

**Example:**

```text
Client sends a complete request, then shuts down its output.
Server observes read results 5, 0, then -1 over several turns.
Server can still write the queued reply before closing.
```

**Deep dive / verification:** Handle EOF at a frame boundary differently from an incomplete header or payload. Read readiness can represent end-of-stream or a pending error. Log normal peer shutdown, protocol truncation, and I/O exceptions as distinct outcomes.

**Follow-ups:** Does a successful final write prove the client handled the reply? It establishes local write progress. A business acknowledgement from the peer, if required, needs a protocol message and its own timeout.

**Primary references:** [Java 21 SocketChannel read and shutdownOutput](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SocketChannel.html) and [SelectionKey.OP_READ](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SelectionKey.html#OP_READ).

---

**4. A single gathering write completes the header and only part of the payload. Where should the next write begin?**

**Say aloud:** “A gathering write sends bytes from several buffers in order. It lets me keep a header and a payload separate, which can save a concatenation copy. The write may consume only some bytes, and the channel advances each buffer’s position by the bytes it used. I keep those positions with the pending frame. On the next writable turn I continue from the first buffer with bytes remaining. Rewinding the array’s buffers would send the header again and corrupt the byte stream. I also keep later frames queued until this frame’s unsent bytes are gone. I would script a short write crossing the header boundary, a zero write, and then completion, and check that the final bytes are exact.”

**Example:**

```text
Header remaining 4 bytes; payload remaining 6 bytes.
A gathering write returns 7.
Header has 0 remaining; payload has 3 remaining.
Resume with those 3 payload bytes.
```

**Deep dive / verification:** The sum of the buffer position advances should match the returned byte count. Retain the contents until each write completes, including across event-loop turns. Gathering avoids an application-side concatenation step. The API gives no universal system-call count or throughput guarantee.

**Follow-ups:** Can I batch several frames into one gathering write? Yes, if their buffers are supplied in wire order and the implementation keeps the partially consumed tail and each frame’s completion boundary.

**Primary reference:** [Java 21 SocketChannel gathering write](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SocketChannel.html#write(java.nio.ByteBuffer%5B%5D,int,int)).

---

**5. An idle loop keeps dispatching an old readable key. Who owns removing it?**

**Say aloud:** “A selector waits for I/O readiness on registered channels. A selection key records a channel registration, the operations I am interested in, and which operations were observed ready. With the classic selected-key-set API, the application removes each selected key as it processes it. Another select call can leave a previously selected key in the set, with earlier ready bits still present. I remove the key from the iterator before dispatch and check that it is still valid. Removing it from the selected set keeps the registration intact, so the selector can report it again when appropriate. I would send one message, leave the connection idle, and confirm the loop stops dispatching reads after draining the bytes.”

**Example:**

```text
select → selected keys contain A
Iterator takes and removes A; dispatch drains its input.
A stays registered for future read readiness.
```

**Deep dive / verification:** Keep classic set iteration on the event loop. Check key validity again between handlers if one handler can close the channel before another ready operation runs. An empty selection can occur for several reasons, including a wakeup. Check the independent task queue even if no channel is selected.

**Follow-ups:** How does cancellation differ? Cancellation invalidates the registration and schedules its removal during selection. It serves connection cleanup, while selected-set removal consumes the current readiness notification.

**Primary references:** [Java 21 Selector selection steps](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/Selector.html) and [SelectionKey.cancel](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SelectionKey.html#cancel()).

---

**6. A worker has completed a reply, but the selector is asleep. How do you deliver the reply across threads?**

**Say aloud:** “I give the selector thread ownership of the connection’s pending writes and its interest set. A worker publishes a reply command into a thread-safe queue and then calls wakeup. The queue transfers the command and its initialized data. Wakeup makes a blocked selection return, or causes the next blocking selection to return promptly. The loop drains commands, verifies the connection still owns that request, appends the reply, and enables write interest. I publish before waking because the opposite order lets the loop wake, see no command, and sleep again. Several wakeups can coalesce, so the queue is the source of pending work. I would force submission just before the loop blocks, and also after the connection has closed.”

**Example:**

```text
Worker: offer reply for connection generation 12 → wakeup
Loop: poll command → confirm generation 12 → queue reply → enable OP_WRITE
A reply for a retired generation is discarded.
```

**Deep dive / verification:** A bounded queue or reserved capacity needs an explicit admission-failure path so replies are never silently dropped. With a capped drain per turn, do not block while commands remain. A selectNow call can consume a pending wakeup, so the loop must recheck queued work before any subsequent blocking select.

**Follow-ups:** Can a worker just change interestOps? Java permits interest-set updates, but changes during selection apply to a later selection. A queued command also makes the pending bytes and connection state part of the same loop-owned transition.

**Primary references:** [Java 21 Selector.wakeup](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/Selector.html#wakeup()) and [BlockingQueue memory consistency](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/BlockingQueue.html).

---

**7. A slow client fills the outbound queue while idle sockets keep waking the selector. Which signals should drive the loop?**

**Say aloud:** “I separate socket writability from the application’s ability to admit more work. A socket often accepts writes while there is nothing to send, so I enable write interest only while bytes are pending. If a write returns zero, I keep the remainder and wait for readiness. Once the queue drains, I remove write interest. To bound memory, I track pending bytes plus any reserved bytes for work already admitted. I pause additional requests at a high threshold and resume below a lower one to avoid toggling each time a few bytes move. I also set an absolute cap and a drain deadline. I would run a non-reading client alongside a healthy one and check CPU, memory, and both clients’ progress.”

**Example:**

```text
Illustrative thresholds: pause admission at 64 KiB, resume below 32 KiB.
The queue drains to 24 KiB → resume admission.
The queue drains to 0 bytes → remove OP_WRITE.
```

**Deep dive / verification:** Decide which inbound traffic is safe to pause. A protocol may require reading credit updates or control frames while data admission is suspended. Account for bytes already read or queued by workers, and enforce both per-connection and global bounds.

**Follow-ups:** Why a byte limit rather than just a message limit? Message sizes vary. Bound bytes to constrain memory, and also bound message count if per-message overhead is significant.

**Primary references:** [Java 21 SelectionKey operation sets](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SelectionKey.html) and [SocketChannel nonblocking writes](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SocketChannel.html#write(java.nio.ByteBuffer)).

---

**8. An asynchronous write times out. Is it safe to resend the whole message on the same channel?**

**Say aloud:** “An asynchronous socket starts an operation and reports its result later. A timed Java write can end with an InterruptedByTimeoutException, but that outcome leaves uncertainty about bytes that reached the stream. If the implementation cannot guarantee there was no write, subsequent writes may fail with a runtime exception. Retrying the entire frame on that connection can also append it to an unknown partial prefix. I would retire the connection and follow the application’s recovery contract. For a retriable command I would reconnect and reuse a request ID that the receiver durably deduplicates. Reconnecting costs time, and deduplication costs storage, so the policy should match the operation’s impact. I would inject timeouts around partial writes and lost acknowledgements.”

**Example:**

```text
Frame carries command ID 391.
Write timeout leaves the transmitted prefix uncertain.
Reconnect and retry 391 only if the server can resolve duplicates safely.
```

**Deep dive / verification:** Treat the affected buffer as suspect after a timed operation and follow the channel’s guidance for disposal. A completion callback for a successful write may report a partial count. Keep transport progress separate from a durable acknowledgement of the business operation.

**Follow-ups:** Can a second write use the same channel while the first is pending? The API allows one outstanding write at a time and can throw WritePendingException. Serialize writes per channel while allowing independent read progress.

**Primary reference:** [Java 21 AsynchronousSocketChannel timeouts and concurrency](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/AsynchronousSocketChannel.html).

---

**9. Heap usage is stable while the process’s memory footprint grows after a buffer-pool change. What would you measure?**

**Say aloud:** “A direct byte buffer can store its payload outside the normal garbage-collected heap. Heap usage alone can therefore miss growth in native I/O buffers. I would compare process resident memory, meaning pages the operating system currently holds in RAM, with the JVM’s direct buffer pool estimates and our own measurements of leased, free, and queued buffer bytes. Then I would look for slow clients retaining leases, oversized buffers sitting in the pool, or a path that skips release on failure. Direct buffers can reduce intermediate copies for native I/O, but allocation costs and footprint can offset the gain. I would compare bounded heap and direct pools under the same workload, including slow connections and reconnects.”

**Example:**

```text
Illustrative pool: 100 leased buffers × 256 KiB = 25 MiB of capacity.
Compare leased capacity, pooled capacity, JVM direct metrics, and process RSS.
```

**Deep dive / verification:** BufferPoolMXBean exposes estimated count, capacity, and memory used. Those metrics do not account for the whole process, and capacity and memory used can differ. Make the pool’s own lease ledger authoritative for admission, and test that error and cancellation paths return ownership exactly once.

**Follow-ups:** Should every small temporary buffer be direct? Start with representative measurements. Direct buffers typically have higher allocation and deallocation costs, and sustained native I/O on reused buffers is the scenario most likely to justify them.

**Primary references:** [Java 21 ByteBuffer direct buffers](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/ByteBuffer.html) and [BufferPoolMXBean](https://docs.oracle.com/en/java/javase/21/docs/api/java.management/java/lang/management/BufferPoolMXBean.html).

---

**10. FileChannel.transferTo returns fewer bytes than requested. Which offset should the sender use next?**

**Say aloud:** “I treat transferTo as a progress operation. It takes an explicit source offset and count, and it leaves the source channel’s current position alone. I keep my own next offset and advance it by the returned byte count. A short count can happen at the end of the file or when a nonblocking target cannot accept the full request. A zero return needs a progress decision, such as waiting for socket writability or failing if the promised source extent has disappeared. A stable source and explicit byte range make that check tractable. The platform may optimize this path, but I would test scripted short and zero counts, a slow peer, and a file shorter than advertised.”

**Example:**

```text
Source offset 1,000; requested 800 bytes; returned 300.
Next offset 1,300; outstanding count 500.
A zero result leaves both counters unchanged.
```

**Deep dive / verification:** Validate range arithmetic with long offsets. Limit work per event-loop turn. Socket readiness covers the target side, so assess whether file access itself can stall the loop on the intended platform. Keep any receiver-confirmed resume checkpoint separate from the local transfer cursor.

**Follow-ups:** Can a restart resume from the sender’s last transfer count? Only if the protocol verifies the receiver’s equivalent durable progress against the same source version. A local count alone gives no such evidence.

**Primary reference:** [Java 21 FileChannel.transferTo](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/FileChannel.html#transferTo(long,long,java.nio.channels.WritableByteChannel)).

---

**11. Decode length-prefixed frames from arbitrary chunks with bounded memory. What state do you retain?**

**Say aloud:** “I keep an explicit header state and payload state. Assume the header is a four-byte signed big-endian length and the allowed payload is zero through sixty-four kibibytes. I accumulate exactly four header bytes, decode the length, and check its range before reserving memory. Then I consume exactly that many bytes across as many chunks as needed. I emit a zero-length frame as soon as the header completes. After a complete payload I reset to header state and keep consuming the current chunk. At end-of-stream, any partial header or payload is a truncation. Processing is linear in bytes plus emitted frames. I would enumerate all split points and verify the same output, then test negative lengths and early EOF.”

**Example:**

```text
Chunks in hex:
[00 00] [00 02 41] [42 00 00 00 00]
Decoded frames: "AB", then an empty payload.
```

**Deep dive / verification:** The state uses a fixed four-byte header plus at most the configured payload cap, excluding emitted frames and upstream chunks. A fleet of connections can still exceed the memory budget, so combine per-frame validation with global admission and a partial-frame deadline. Compare every partition of small fixtures against a simple decoder of a contiguous stream.

**Follow-ups:** How would you stream a large payload? Pass bounded chunks to a sink that can apply backpressure. If integrity validation gates publication, stage the output until the entire frame passes validation.

**Primary reference:** [Java 21 ByteBuffer.getInt and byte order](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/ByteBuffer.html).

---

**12. One writable connection monopolizes a loop. How would you schedule bounded turns?**

**Say aloud:** “I keep a first-in first-out deque of runnable connections with at most one entry per connection. A turn pops one connection and attempts at most a byte budget and a call budget. If it still has work and used its budget while making progress, I put it at the tail. If a write returns zero, I park it until a fresh writable notification. Empty or closed connections drop out. That keeps a large upload from taking every turn when other connections are runnable. Deque operations are amortized constant time and the scheduler stores at most one entry per runnable connection. I would test a large sender, a tiny reply, and a blocked socket, and assert the turn order and output bytes.”

**Example:**

```text
Initial runnable order: A, B, C. Budget: 4 bytes per turn.
A sends 4 of 9 → tail. B sends its only byte → done.
C writes zero → parked. A's next turn sends 4 more.
First three turns: A → B → C.
```

**Deep dive / verification:** A byte budget must cap bytes offered in the actual write, for example with a bounded buffer view and explicit advancement of the owning cursor. Poll for new readiness after bounded batches so a busy runnable deque cannot starve arrivals. Preserve runnable membership when duplicate readiness arrives, and account for closed connections awaiting queue removal.

**Follow-ups:** Does this guarantee equal throughput? It provides scheduling opportunities to eligible connections. Different network speeds, readiness patterns, and actual work per turn still affect throughput. Weighted budgets can represent explicit service priorities.

**Primary references:** [Java 21 ArrayDeque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayDeque.html) and [SocketChannel.write](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/channels/SocketChannel.html#write(java.nio.ByteBuffer)).

**Coverage** · Buffer state and byte order, TCP half-close, gathering writes, selector readiness, cross-thread handoff, flow control, asynchronous timeouts, native memory, file transfer, incremental decoding, and fair scheduling.

**Next set** · Carry bounded admission and partial-progress reasoning into replay isolation, event-time completeness, and recovery after downstream effects partially succeed.
