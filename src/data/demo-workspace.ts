/**
 * Zero-config demo workspace.
 *
 * All four sources are SYNTHETIC: the two videos are rendered by
 * scripts/generate_demo_videos.py, and the article and paper are fictional
 * documents written for this demo. Repository and documentation links point to
 * real projects; their verification metadata is a stored snapshot, and you can
 * re-check them live from the Extracted Links tab.
 *
 * The frame statistics are the real output of the dHash deduplicator on the
 * bundled videos (256-bit hash, threshold 12, 1 sample / second).
 *
 * The workspace contains exactly one CONTRADICTS relation:
 *   Video "Rust Async in Practice" @ 01:05  vs  Benchmark article p.2
 */
import type { AtomicClaim, Entity, Relation, Source, VisualResource, Workspace } from "@/lib/types";

const SNAPSHOT = "2026-12-01T09:00:00.000Z";

function claims(sourceId: string, rows: [id: string, at: number, text: string, quote: string][], unit: "s" | "page"): AtomicClaim[] {
  return rows.map(([id, at, text, evidenceQuote]) => ({
    id,
    sourceId,
    text,
    evidenceQuote,
    anchor: unit === "s" ? { seconds: at } : { page: at },
  }));
}

// ───────────────────────────────── Video A ─────────────────────────────────

const ECHO = "src_vid_echo";
const echo: Source = {
  id: ECHO,
  kind: "video",
  title: "Rust Async in Practice — Tokio Echo Server",
  author: "Episode 07 · screen recording",
  origin: "rust-async-in-practice.mov",
  addedAt: SNAPSHOT,
  durationSec: 96,
  mediaUrl: "/demo/rust-async-echo.mp4",
  synthetic: true,
  status: "ready",
  summary:
    "A screencast that builds a TCP echo server with Tokio, explains its work-stealing scheduler, and argues thread-per-core runtimes bring no benefit for I/O-bound servers.",
  frameStats: { sampled: 96, kept: 8, skipped: 88, hashBits: 256, threshold: 12 },
  transcript: [
    { start: 2, end: 8, text: "Welcome back. Today we're building an async echo server in Rust with Tokio." },
    { start: 9, end: 20, text: "Everything starts at github.com/tokio-rs/tokio — it gives you I/O, networking, scheduling and timers. API docs live on docs.rs/tokio." },
    { start: 21, end: 32, text: "Create the project, then add tokio with the full feature flag." },
    { start: 33, end: 40, text: "The main function is annotated with tokio main, we bind a TcpListener on port 8080 and loop on accept." },
    { start: 40, end: 48, text: "Every accepted socket gets its own task via tokio spawn, and we just copy the reader into the writer." },
    { start: 49, end: 54, text: "Tasks are lightweight — you can have hundreds of thousands of them, they're not OS threads." },
    { start: 54, end: 60, text: "When a worker runs out of work it steals tasks from other workers' queues. By default you get one worker per core." },
    { start: 61, end: 65, text: "Now the question I get a lot: should I use a thread-per-core runtime instead?" },
    { start: 65, end: 70, text: "For an I/O-bound echo server, work-stealing gives you the lowest p99 latency. There's honestly no reason to go thread-per-core for this." },
    { start: 70, end: 73, text: "That said, always measure with real traffic before you switch runtimes." },
    { start: 73, end: 84, text: "If you want a bigger example, mini-redis on the tokio-rs GitHub is the best place to learn idiomatic patterns." },
    { start: 85, end: 96, text: "Finally, install tokio-console to watch your tasks live." },
  ],
  claims: claims(
    ECHO,
    [
      ["c_echo_1", 9, "Tokio provides I/O, networking, scheduling and timer primitives for asynchronous Rust applications.", "it gives you I/O, networking, scheduling and timers"],
      ["c_echo_2", 21, "Tokio is added to a project with the `full` feature flag to enable every runtime component.", "$ cargo add tokio --features full"],
      ["c_echo_3", 33, "A minimal Tokio echo server binds a TcpListener inside a #[tokio::main] function and loops on accept().", 'let listener = TcpListener::bind("0.0.0.0:8080").await?;'],
      ["c_echo_4", 40, "Each accepted connection is handled by its own task created with tokio::spawn.", "Every accepted socket gets its own task via tokio spawn"],
      ["c_echo_5", 49, "Tokio tasks are lightweight and are not mapped one-to-one onto OS threads.", "Tasks are lightweight — you can have hundreds of thousands of them, they're not OS threads."],
      ["c_echo_6", 54, "Tokio's scheduler is work-stealing: idle workers take tasks from busy workers' queues.", "Idle workers steal tasks from busy workers' queues"],
      ["c_echo_7", 55, "Tokio's default multi-threaded runtime starts one worker thread per CPU core.", "Default runtime: one worker thread per CPU core"],
      ["c_echo_8", 65, "For I/O-bound echo-style servers, a work-stealing scheduler yields the lowest p99 latency, so a thread-per-core runtime offers no benefit.", "work-stealing gives you the lowest p99 latency. There's honestly no reason to go thread-per-core for this."],
      ["c_echo_9", 70, "Runtime changes should be validated against real traffic before switching.", "always measure with real traffic before you switch runtimes"],
      ["c_echo_10", 73, "The mini-redis repository demonstrates idiomatic Tokio patterns such as framing, shutdown and backpressure.", "Idiomatic patterns: framing, shutdown, backpressure"],
      ["c_echo_11", 85, "tokio-console can be installed with cargo to inspect running Tokio tasks live.", "$ cargo install --locked tokio-console"],
    ],
    "s",
  ),
  resources: [],
};

echo.resources = [
  res(ECHO, "r_echo_1", "repo", "https://github.com/tokio-rs/tokio", "https://github.com/tokio-rs/tokio", "tokio-rs/tokio", 0.98, "visual", 8, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - tokio-rs/tokio: A runtime for writing reliable asynchronous applications with Rust.",
    description: "A runtime for writing reliable asynchronous applications with Rust. Provides I/O, networking, scheduling, timers, ...",
  }),
  res(ECHO, "r_echo_2", "url", "docs.rs/tokio", "https://docs.rs/tokio", "docs.rs/tokio", 0.74, "spoken", 9, {
    status: "REDIRECTED",
    httpStatus: 200,
    finalUrl: "https://docs.rs/tokio/latest/tokio/",
    title: "tokio - Rust",
    description: "A runtime for writing reliable network applications without compromising speed.",
  }),
  res(ECHO, "r_echo_3", "command", "$ cargo add tokio --features full", null, "cargo add tokio --features full", 0.97, "visual", 20),
  res(ECHO, "r_echo_4", "repo", "https://githuh.com/tokio-rs/mini-redis", "https://github.com/tokio-rs/mini-redis", "tokio-rs/mini-redis", 0.81, "visual", 72, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - tokio-rs/mini-redis: Incomplete Redis client and server implementation using Tokio - for learning purposes only",
    typoFix: { from: "githuh.com", to: "github.com" },
  }),
  res(ECHO, "r_echo_5", "command", "$ cargo install --locked tokio-console", null, "cargo install --locked tokio-console", 0.95, "visual", 84),
  res(ECHO, "r_echo_6", "repo", "https://github.com/tokio-rs/console", "https://github.com/tokio-rs/console", "tokio-rs/console", 0.93, "visual", 84, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - tokio-rs/console: a debugger for async rust!",
  }),
];

// ───────────────────────────────── Video B ─────────────────────────────────

const TPC = "src_vid_tpc";
const tpc: Source = {
  id: TPC,
  kind: "video",
  title: "Thread-per-Core I/O with io_uring",
  author: "Systems talk · recording",
  origin: "thread-per-core-io-uring.mp4",
  addedAt: SNAPSHOT,
  durationSec: 84,
  mediaUrl: "/demo/thread-per-core.mp4",
  synthetic: true,
  status: "ready",
  summary:
    "A systems talk introducing io_uring and sharded thread-per-core runtimes (Monoio, Glommio), including their operational caveats.",
  frameStats: { sampled: 84, kept: 7, skipped: 77, hashBits: 256, threshold: 12 },
  transcript: [
    { start: 2, end: 8, text: "This talk is about thread-per-core I/O on top of io_uring." },
    { start: 9, end: 16, text: "io_uring gives you a submission queue and a completion queue shared with the kernel, so you can batch many operations into a single io_uring_enter call." },
    { start: 16, end: 22, text: "Networking ops need Linux 5.6 or newer. The original paper at kernel.dk is still the best reference." },
    { start: 23, end: 34, text: "Monoio from ByteDance is a thread-per-core runtime built on io_uring — tasks never migrate between threads." },
    { start: 35, end: 44, text: "Adding it is just cargo add monoio." },
    { start: 45, end: 50, text: "The key idea is to shard connections, not tasks: an accepted socket stays pinned to one core for its whole life." },
    { start: 50, end: 58, text: "No cross-thread wakeups, no shared run queue, and the connection's data stays hot in that core's caches." },
    { start: 59, end: 70, text: "Glommio from Datadog takes the same approach with latency-aware task queues." },
    { start: 71, end: 84, text: "There are caveats. Uneven load needs explicit rebalancing, it's Linux-only, containers often block io_uring by default, and much of the ecosystem assumes Tokio." },
  ],
  claims: claims(
    TPC,
    [
      ["c_tpc_1", 9, "io_uring shares a submission queue and a completion queue with the kernel, so many operations can be batched into one io_uring_enter call.", "Batch many syscalls with a single io_uring_enter"],
      ["c_tpc_2", 16, "io_uring networking operations require Linux 5.6 or newer.", "Requires Linux 5.6+ for networking ops"],
      ["c_tpc_3", 23, "Monoio is a thread-per-core Rust runtime built on io_uring in which tasks never migrate between threads.", "No work stealing: tasks never migrate between threads"],
      ["c_tpc_4", 45, "Thread-per-core designs pin each accepted connection to a single core for its entire lifetime.", "Pin each accepted socket to one core for its lifetime"],
      ["c_tpc_5", 50, "Pinning connections removes cross-thread wakeups and the shared run queue, keeping connection data in that core's L1/L2 cache.", "Data stays hot in that core's L1/L2 cache"],
      ["c_tpc_6", 59, "Glommio implements thread-per-core with cooperative, latency-aware task queues.", "Cooperative scheduling with latency-aware task queues"],
      ["c_tpc_7", 71, "Thread-per-core runtimes need explicit rebalancing when connection load is uneven.", "Uneven connection load needs explicit rebalancing"],
      ["c_tpc_8", 75, "Container runtimes may block io_uring by default.", "containers may block io_uring by default"],
      ["c_tpc_9", 78, "Many Rust ecosystem crates assume a Tokio runtime.", "Ecosystem crates often assume a Tokio runtime"],
    ],
    "s",
  ),
  resources: [],
};

tpc.resources = [
  res(TPC, "r_tpc_1", "url", "ref: https://kernel.dk/io_uring.pdf", "https://kernel.dk/io_uring.pdf", "Efficient IO with io_uring (kernel.dk)", 0.9, "visual", 8, {
    status: "LIVE",
    httpStatus: 200,
    title: "io_uring.pdf",
  }),
  res(TPC, "r_tpc_2", "repo", "https://github.com/bytedance/monoio", "https://github.com/bytedance/monoio", "bytedance/monoio", 0.97, "visual", 22, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - bytedance/monoio: Rust async runtime based on io-uring.",
  }),
  res(TPC, "r_tpc_3", "command", "$ cargo add monoio", null, "cargo add monoio", 0.98, "visual", 34),
  res(TPC, "r_tpc_4", "repo", "https://github.com/DataDog/glommio", "https://github.com/DataDog/glommio", "DataDog/glommio", 0.96, "visual", 58, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - DataDog/glommio: Glommio is a thread-per-core crate that makes writing highly parallel asynchronous applications in a thread-per-core architecture easier for rustaceans.",
  }),
];

// ───────────────────────────────── Article ─────────────────────────────────

const BENCH = "src_art_bench";
const benchPages = [
  `Echo Server Tail Latency: Work-Stealing vs Thread-per-Core
Latency Notes — benchmark write-up (fictional publication, demo content)

Why we ran this
Runtime choice in async Rust is usually settled by habit. We wanted numbers for the simplest possible network service: a TCP echo server.

Setup
We ran a TCP echo server on a 16-core bare-metal host with 64-byte payloads and 10k to 50k concurrent connections. The same handler code was compiled against Tokio's multi-threaded, work-stealing runtime and against Monoio's thread-per-core runtime on io_uring. Each configuration ran for 10 minutes after a 2-minute warm-up. The load generator ran on a separate host on the same switch.
Harness code: https://latency-notes.example/bench-harness`,
  `Results
At 10k connections, p99 latency was within 4% between the two runtimes.
At 50k uniformly loaded connections, the thread-per-core configuration had 38% lower p99 latency than work-stealing Tokio (412 µs vs 665 µs).
Throughput differed by less than 6% at every connection count.

Where the gap comes from
Profiling attributes most of the p99 gap to cross-core task migration and wakeups in the work-stealing scheduler: under high fan-in, a task woken on one core is often polled on another, and its connection buffers must be pulled into a cold cache.`,
  `Caveats
Work-stealing was clearly better under skewed load: when 20% of connections carried 80% of the traffic, Tokio's p99 was 2.1x lower than the thread-per-core configuration, whose hot cores queued requests while others idled.
Our results apply to Linux 6.x hosts with io_uring available. Containers whose seccomp profile blocks io_uring were not measured.

Takeaway
"Work-stealing is always best for I/O" and "thread-per-core is always faster" are both wrong. Connection count and load distribution decide.`,
];
const bench: Source = {
  id: BENCH,
  kind: "article",
  title: "Echo Server Tail Latency: Work-Stealing vs Thread-per-Core",
  author: "Latency Notes (fictional)",
  origin: "https://latency-notes.example/echo-tail-latency",
  addedAt: SNAPSHOT,
  synthetic: true,
  status: "ready",
  pages: benchPages,
  summary:
    "A benchmark of a Rust TCP echo server comparing Tokio's work-stealing runtime with Monoio's thread-per-core runtime across connection counts and load distributions.",
  claims: claims(
    BENCH,
    [
      ["c_bench_1", 1, "The benchmark ran a TCP echo server on a 16-core bare-metal host with 64-byte payloads and 10k–50k concurrent connections.", "We ran a TCP echo server on a 16-core bare-metal host with 64-byte payloads and 10k to 50k concurrent connections."],
      ["c_bench_2", 2, "At 10k connections, p99 latency of work-stealing Tokio and thread-per-core Monoio was within 4%.", "At 10k connections, p99 latency was within 4% between the two runtimes."],
      ["c_bench_3", 2, "At 50k uniformly loaded connections, thread-per-core had 38% lower p99 latency than work-stealing Tokio (412 µs vs 665 µs).", "the thread-per-core configuration had 38% lower p99 latency than work-stealing Tokio (412 µs vs 665 µs)"],
      ["c_bench_4", 2, "Throughput differed by less than 6% between the runtimes at every connection count.", "Throughput differed by less than 6% at every connection count."],
      ["c_bench_5", 2, "The p99 gap is mostly caused by cross-core task migration and wakeups in the work-stealing scheduler.", "Profiling attributes most of the p99 gap to cross-core task migration and wakeups in the work-stealing scheduler"],
      ["c_bench_6", 3, "Under skewed load (20% of connections carrying 80% of traffic), work-stealing Tokio had 2.1x lower p99 latency than thread-per-core.", "when 20% of connections carried 80% of the traffic, Tokio's p99 was 2.1x lower than the thread-per-core configuration"],
      ["c_bench_7", 3, "The results only apply to Linux 6.x hosts with io_uring available; containers that block io_uring were not measured.", "Our results apply to Linux 6.x hosts with io_uring available."],
    ],
    "page",
  ),
  resources: [],
};
bench.resources = [
  res(BENCH, "r_bench_1", "url", "https://latency-notes.example/bench-harness", "https://latency-notes.example/bench-harness", "Benchmark harness", 0.99, "text", 1, {
    status: "UNREACHABLE",
    error: "getaddrinfo ENOTFOUND latency-notes.example",
  }, "page"),
  res(BENCH, "r_bench_2", "tool", "Monoio", "https://github.com/bytedance/monoio", "Monoio", 0.95, "text", 1, {
    status: "LIVE",
    httpStatus: 200,
    title: "GitHub - bytedance/monoio: Rust async runtime based on io-uring.",
  }, "page"),
];

// ───────────────────────────────── Paper PDF ─────────────────────────────────

const PAPER = "src_pdf_paper";
const paperPages = [
  `Thread-per-Core Architectures for Low-Latency Network Services
A. Okafor, J. Reyes — workshop preprint (synthetic demo document)

Abstract
Shared-nothing thread-per-core designs reduce tail latency by eliminating cross-core synchronization on the request path. We survey the design space, quantify the cost of task migration, and characterise the regime in which static sharding underperforms work-stealing.`,
  `2. Locality and migration
When a runnable task moves to another core, its working set must be re-fetched. Migrating a task to another core causes cache misses that inflate tail latency, and the effect grows with the number of concurrently runnable tasks per core.
Pinning a connection to a single core removes the need for atomic run-queue operations and cross-core wakeup notifications.`,
  `3. Load imbalance
Static per-core sharding performs best when load is uniformly distributed across connections. Under skewed load, thread-per-core systems require explicit rebalancing or work donation to avoid hot cores, because no idle core can take over queued work.
Work-stealing schedulers absorb skew automatically, at the price of migration costs described in Section 2.`,
  `4. Recommendations
Runtime choice should be driven by load distribution and the latency SLO rather than by a single default. For uniformly loaded, connection-heavy services with strict p99 targets, thread-per-core is the stronger default; for skewed or bursty workloads, work-stealing remains safer unless the system implements rebalancing.`,
];
const paper: Source = {
  id: PAPER,
  kind: "pdf",
  title: "Thread-per-Core Architectures for Low-Latency Network Services",
  author: "A. Okafor, J. Reyes (fictional)",
  origin: "thread-per-core-preprint.pdf",
  addedAt: SNAPSHOT,
  synthetic: true,
  status: "ready",
  pages: paperPages,
  summary:
    "A survey-style paper on shared-nothing thread-per-core runtimes: why they cut tail latency, when task migration hurts, and why skewed load favours work-stealing.",
  claims: claims(
    PAPER,
    [
      ["c_paper_1", 1, "Shared-nothing thread-per-core designs reduce tail latency by removing cross-core synchronization from the request path.", "Shared-nothing thread-per-core designs reduce tail latency by eliminating cross-core synchronization on the request path."],
      ["c_paper_2", 2, "Migrating a task to another core causes cache misses that inflate tail latency.", "Migrating a task to another core causes cache misses that inflate tail latency"],
      ["c_paper_3", 3, "Static per-core sharding performs best when load is uniformly distributed across connections.", "Static per-core sharding performs best when load is uniformly distributed across connections."],
      ["c_paper_4", 3, "Under skewed load, thread-per-core systems need explicit rebalancing or work donation to avoid hot cores.", "Under skewed load, thread-per-core systems require explicit rebalancing or work donation to avoid hot cores"],
      ["c_paper_5", 4, "Runtime choice should follow the workload's load distribution and latency SLO rather than a single default.", "Runtime choice should be driven by load distribution and the latency SLO rather than by a single default."],
    ],
    "page",
  ),
  resources: [],
};

// ───────────────────────────────── Relations ─────────────────────────────────

function rel(
  id: string,
  type: Relation["type"],
  fromClaimId: string,
  toClaimId: string,
  rationale: string,
  confidence: number,
  conflictResolutionNote?: string,
): Relation {
  const src = (cid: string) => allClaims.find((c) => c.id === cid)!.sourceId;
  return { id, type, fromClaimId, toClaimId, fromSourceId: src(fromClaimId), toSourceId: src(toClaimId), rationale, confidence, conflictResolutionNote };
}

const allClaims = [echo, tpc, bench, paper].flatMap((s) => s.claims);

const relations: Relation[] = [
  rel(
    "rel_1",
    "CONTRADICTS",
    "c_bench_3",
    "c_echo_8",
    "The video states work-stealing always gives the lowest p99 for echo servers, but the benchmark measured 38% lower p99 for thread-per-core at 50k uniformly loaded connections.",
    0.9,
    "Both hold under different conditions. The video's claim matches the benchmark at 10k connections (p99 within 4%) and under skewed load (work-stealing 2.1x better), but fails for high connection counts with uniform load. Treat 'no reason to go thread-per-core' as too strong: decide by connection count and load distribution, as the paper recommends.",
  ),
  rel("rel_2", "SUPPORTS", "c_paper_2", "c_bench_5", "The paper's migration analysis independently explains the benchmark's attribution of the p99 gap to cross-core task migration.", 0.88),
  rel("rel_3", "SUPPORTS", "c_paper_1", "c_bench_3", "The paper's argument that removing cross-core synchronization cuts tail latency is consistent with the measured 38% p99 reduction.", 0.8),
  rel("rel_4", "SUPPORTS", "c_paper_4", "c_tpc_7", "Both the paper and the talk state that thread-per-core designs need explicit rebalancing under uneven load.", 0.92),
  rel("rel_5", "SUPPORTS", "c_bench_6", "c_paper_4", "The skewed-load benchmark result is empirical evidence for the paper's hot-core argument.", 0.86),
  rel("rel_6", "SUPPORTS", "c_bench_6", "c_echo_6", "Work-stealing winning under skewed load corroborates the video's description of idle workers stealing queued tasks.", 0.7),
  rel("rel_7", "EXTENDS", "c_tpc_5", "c_paper_2", "The talk adds the concrete mechanism: pinned connections avoid wakeups and keep data in L1/L2 cache.", 0.84),
  rel("rel_8", "EXTENDS", "c_tpc_3", "c_paper_1", "Monoio is a concrete implementation of the shared-nothing thread-per-core design the paper describes.", 0.82),
  rel("rel_9", "EXTENDS", "c_paper_5", "c_echo_9", "The paper turns 'measure before switching' into explicit criteria: load distribution and the latency SLO.", 0.74),
  rel("rel_10", "EXTENDS", "c_tpc_8", "c_bench_7", "The talk's container caveat explains why the benchmark excluded containers that block io_uring.", 0.72),
];

// ───────────────────────────────── Entities ─────────────────────────────────

const entities: Entity[] = [
  { id: "e_tokio", name: "Tokio", type: "technology", sourceIds: [ECHO, BENCH, TPC] },
  { id: "e_iouring", name: "io_uring", type: "technology", sourceIds: [TPC, BENCH] },
  { id: "e_monoio", name: "Monoio", type: "technology", sourceIds: [TPC, BENCH] },
  { id: "e_glommio", name: "Glommio", type: "technology", sourceIds: [TPC] },
  { id: "e_ws", name: "Work-stealing scheduler", type: "concept", sourceIds: [ECHO, BENCH, PAPER] },
  { id: "e_tpc", name: "Thread-per-core", type: "concept", sourceIds: [TPC, BENCH, PAPER, ECHO] },
  { id: "e_p99", name: "p99 tail latency", type: "concept", sourceIds: [ECHO, BENCH, PAPER] },
  { id: "e_console", name: "tokio-console", type: "technology", sourceIds: [ECHO] },
];

function res(
  sourceId: string,
  id: string,
  kind: VisualResource["kind"],
  raw: string,
  ocrCorrectedUrl: string | null,
  label: string,
  confidence: number,
  origin: VisualResource["origin"],
  at: number,
  link?: VisualResource["link"],
  unit: "s" | "page" = "s",
): VisualResource {
  return {
    id,
    sourceId,
    kind,
    raw,
    ocrCorrectedUrl,
    label,
    confidence,
    origin,
    anchor: unit === "s" ? { seconds: at } : { page: at },
    link: link ? { checkedAt: SNAPSHOT, finalUrl: link.finalUrl ?? ocrCorrectedUrl ?? undefined, ...link } : undefined,
  };
}

export function createDemoWorkspace(): Workspace {
  // Deep copy so the store can mutate freely.
  return structuredClone({
    id: "ws_demo",
    title: "Async Rust Runtimes — Tail Latency",
    demo: true,
    sources: [echo, bench, paper, tpc],
    relations,
    entities,
  });
}

export const DEMO_SUGGESTED_QUESTIONS = [
  "Is thread-per-core worth it for an echo server?",
  "Why does task migration hurt p99 latency?",
  "Which repos should I clone to try both runtimes?",
];
