#!/usr/bin/env python3
"""
Renders the two synthetic screen-recording videos used by the NexusGraph demo
workspace (public/demo/*.mp4).

The videos are deliberately built like real tutorial screencasts: long static
stretches (slides, browser tabs, terminals) with a blinking cursor, separated by
hard visual transitions. That is exactly the shape the client-side dHash
deduplicator is designed to collapse, so the demo's "frames skipped" telemetry is
reproducible: run `npm run demo:videos` and the frame stats printed at the end
match the numbers stored in src/data/demo-workspace.ts.

Requires: Python 3 + Pillow, ffmpeg on PATH, Inter + a monospace font.
"""
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

W, H = 960, 540
FPS_IN = 2  # frames rendered per second of video

BG = (246, 246, 244)
SURFACE = (255, 255, 255)
HAIR = (228, 228, 223)
INK = (18, 18, 17)
SLATE = (107, 107, 102)
ACCENT = (217, 93, 57)
TERM_BG = (18, 18, 17)
TERM_INK = (233, 233, 228)

FONT_DIRS = ["/usr/share/fonts/opentype/inter", "/usr/share/fonts/truetype/inter", os.path.expanduser("~/.fonts")]
MONO_CANDIDATES = [
    "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
]


def find_font(name):
    for d in FONT_DIRS:
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    sys.exit(f"Font {name} not found. Install Inter.")


def mono_path():
    for p in MONO_CANDIDATES:
        if os.path.exists(p):
            return p
    sys.exit("No monospace font found.")


SANS_B = find_font("Inter-SemiBold.otf")
SANS_R = find_font("Inter-Regular.otf")
MONO = mono_path()


def f(path, size):
    return ImageFont.truetype(path, size)


def chrome(d, label):
    """Thin top strip that looks like a recording overlay."""
    d.rectangle([0, 0, W, 28], fill=SURFACE)
    d.line([0, 28, W, 28], fill=HAIR)
    d.ellipse([14, 10, 22, 18], fill=ACCENT)
    d.text((32, 7), label, font=f(MONO, 12), fill=SLATE)


def slide_title(d, t, s):
    d.text((64, 170), s["kicker"], font=f(MONO, 16), fill=ACCENT)
    d.text((64, 200), s["title"], font=f(SANS_B, 46), fill=INK)
    d.text((64, 268), s["subtitle"], font=f(SANS_R, 22), fill=SLATE)
    d.line([64, 330, 200, 330], fill=INK, width=2)


def slide_bullets(d, t, s):
    d.text((64, 70), s["title"], font=f(SANS_B, 32), fill=INK)
    d.line([64, 120, W - 64, 120], fill=HAIR)
    y = 145
    for b in s["bullets"]:
        d.rectangle([64, y + 11, 72, y + 19], fill=ACCENT if b.startswith("!") else INK)
        d.text((88, y), b.lstrip("!"), font=f(SANS_R, 22), fill=INK)
        y += 48
    if s.get("footer"):
        d.text((64, H - 60), s["footer"], font=f(MONO, 15), fill=SLATE)


def slide_browser(d, t, s):
    d.rectangle([40, 50, W - 40, H - 30], fill=SURFACE, outline=HAIR)
    d.rectangle([40, 50, W - 40, 96], fill=(240, 240, 237))
    for i, c in enumerate([(200, 200, 196)] * 3):
        d.ellipse([58 + i * 18, 67, 68 + i * 18, 77], fill=c)
    d.rounded_rectangle([130, 60, W - 60, 86], radius=6, fill=SURFACE, outline=HAIR)
    d.text((144, 64), s["url"], font=f(MONO, 15), fill=INK)
    d.text((76, 130), s["heading"], font=f(SANS_B, 30), fill=INK)
    d.text((76, 178), s["desc"], font=f(SANS_R, 19), fill=SLATE)
    y = 240
    for line in s.get("lines", []):
        d.rectangle([76, y, 76 + len(line) * 9, y + 10], fill=(234, 234, 230))
        d.text((76, y + 18), line, font=f(SANS_R, 16), fill=SLATE)
        y += 56


def slide_terminal(d, t, s):
    d.rectangle([40, 50, W - 40, H - 30], fill=TERM_BG)
    d.text((60, 62), s.get("cwd", "~/dev"), font=f(MONO, 13), fill=(140, 140, 134))
    y = 100
    lines = s["lines"]
    for line in lines:
        color = TERM_INK if line.startswith("$") else (150, 150, 144)
        d.text((60, y), line, font=f(MONO, 18), fill=color)
        y += 32
    # blinking cursor -> near-duplicate frames the deduplicator must skip
    if int(t * 2) % 2 == 0:
        d.rectangle([60, y + 2, 71, y + 22], fill=TERM_INK)


def slide_code(d, t, s):
    d.rectangle([40, 50, W - 40, H - 30], fill=SURFACE, outline=HAIR)
    d.text((60, 62), s["file"], font=f(MONO, 13), fill=SLATE)
    d.line([40, 86, W - 40, 86], fill=HAIR)
    y = 104
    for i, line in enumerate(s["lines"], 1):
        d.text((60, y), f"{i:>2}", font=f(MONO, 16), fill=(180, 180, 175))
        d.text((100, y), line, font=f(MONO, 16), fill=INK)
        y += 26


RENDER = {
    "title": slide_title,
    "bullets": slide_bullets,
    "browser": slide_browser,
    "terminal": slide_terminal,
    "code": slide_code,
}

VIDEOS = {
    "rust-async-echo": {
        "label": "REC  rust-async-in-practice.mov",
        "slides": [
            (0, 8, {"kind": "title", "kicker": "EPISODE 07", "title": "Rust Async in Practice",
                    "subtitle": "Building a Tokio echo server from scratch"}),
            (8, 20, {"kind": "browser", "url": "https://github.com/tokio-rs/tokio",
                     "heading": "tokio-rs/tokio",
                     "desc": "A runtime for writing reliable asynchronous applications with Rust.",
                     "lines": ["I/O, networking, scheduling, timers", "Multi-threaded work-stealing scheduler"]}),
            (20, 32, {"kind": "terminal", "lines": ["$ cargo new echo && cd echo",
                                                    "     Created binary (application) `echo` package",
                                                    "$ cargo add tokio --features full",
                                                    "    Updating crates.io index"]}),
            (32, 48, {"kind": "code", "file": "src/main.rs", "lines": [
                "#[tokio::main]",
                "async fn main() -> io::Result<()> {",
                "    let listener = TcpListener::bind(\"0.0.0.0:8080\").await?;",
                "    loop {",
                "        let (mut sock, _) = listener.accept().await?;",
                "        tokio::spawn(async move {",
                "            let (mut r, mut w) = sock.split();",
                "            io::copy(&mut r, &mut w).await",
                "        });",
                "    }",
                "}"]}),
            (48, 60, {"kind": "bullets", "title": "Why tokio::spawn scales",
                      "bullets": ["Each connection is a lightweight task, not a thread",
                                  "Idle workers steal tasks from busy workers' queues",
                                  "Default runtime: one worker thread per CPU core"]}),
            (60, 72, {"kind": "bullets", "title": "Picking a scheduler for I/O-bound servers",
                      "bullets": ["!Work-stealing gives the lowest p99 latency for echo-style servers",
                                  "!There is no reason to go thread-per-core for this workload",
                                  "Measure with real traffic before changing runtimes"],
                      "footer": "claim: work-stealing >= thread-per-core on tail latency"}),
            (72, 84, {"kind": "browser", "url": "https://github.com/tokio-rs/mini-redis",
                      "heading": "tokio-rs/mini-redis",
                      "desc": "Incomplete Redis client and server implementation using Tokio, for learning.",
                      "lines": ["Idiomatic patterns: framing, shutdown, backpressure"]}),
            (84, 96, {"kind": "terminal", "lines": ["$ cargo install --locked tokio-console",
                                                    "  Installed package `tokio-console`",
                                                    "$ tokio-console",
                                                    "# docs: https://github.com/tokio-rs/console"]}),
        ],
    },
    "thread-per-core": {
        "label": "REC  thread-per-core-io-uring.mp4",
        "slides": [
            (0, 8, {"kind": "title", "kicker": "SYSTEMS TALK", "title": "Thread-per-Core I/O",
                    "subtitle": "Sharded runtimes on io_uring"}),
            (8, 22, {"kind": "bullets", "title": "io_uring in one slide",
                     "bullets": ["Submission queue + completion queue shared with the kernel",
                                 "Batch many syscalls with a single io_uring_enter",
                                 "Requires Linux 5.6+ for networking ops"],
                     "footer": "ref: https://kernel.dk/io_uring.pdf"}),
            (22, 34, {"kind": "browser", "url": "https://github.com/bytedance/monoio",
                      "heading": "bytedance/monoio",
                      "desc": "Rust async runtime based on io_uring, thread-per-core model.",
                      "lines": ["No work stealing: tasks never migrate between threads"]}),
            (34, 44, {"kind": "terminal", "lines": ["$ cargo add monoio", "      Adding monoio to dependencies"]}),
            (44, 58, {"kind": "bullets", "title": "Shard connections, not tasks",
                      "bullets": ["Pin each accepted socket to one core for its lifetime",
                                  "No cross-thread wakeups, no shared run queue",
                                  "Data stays hot in that core's L1/L2 cache"]}),
            (58, 70, {"kind": "browser", "url": "https://github.com/DataDog/glommio",
                      "heading": "DataDog/glommio",
                      "desc": "Thread-per-core crate for I/O-intensive services on Linux.",
                      "lines": ["Cooperative scheduling with latency-aware task queues"]}),
            (70, 84, {"kind": "bullets", "title": "Caveats",
                      "bullets": ["Uneven connection load needs explicit rebalancing",
                                  "Linux-only; containers may block io_uring by default",
                                  "Ecosystem crates often assume a Tokio runtime"]}),
        ],
    },
}


HASH = 16          # 16x16 = 256-bit difference hash (same as src/lib/video/dhash.ts)
THRESHOLD = 12     # min Hamming distance to count as a new visual state


def dhash(img):
    g = img.convert("L").resize((HASH + 1, HASH), Image.BILINEAR)
    px = g.tobytes()
    bits = 0
    for y in range(HASH):
        for x in range(HASH):
            i = y * (HASH + 1) + x
            bits = (bits << 1) | (1 if px[i] > px[i + 1] else 0)
    return bits


def render(name, spec, outdir):
    total = spec["slides"][-1][1]
    tmp = tempfile.mkdtemp()
    hashes = []
    for i in range(total * FPS_IN):
        t = i / FPS_IN
        slide = next(s for s in spec["slides"] if s[0] <= t < s[1])
        img = Image.new("RGB", (W, H), BG)
        d = ImageDraw.Draw(img)
        RENDER[slide[2]["kind"]](d, t, slide[2])
        chrome(d, f'{spec["label"]}   {int(t // 60):02d}:{int(t % 60):02d}')
        img.save(os.path.join(tmp, f"{i:05d}.png"))
        if i % FPS_IN == 0:  # mirror the browser extractor: 1 sample / second
            hashes.append(dhash(img))
    out = os.path.join(outdir, f"{name}.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS_IN), "-i",
                    os.path.join(tmp, "%05d.png"), "-r", "10", "-c:v", "libx264", "-preset", "veryfast",
                    "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(tmp)
    kept, last = 0, None
    for h in hashes:
        if last is None or bin(h ^ last).count("1") > THRESHOLD:
            kept += 1
            last = h
    print(f"{name}: {total}s, sampled {len(hashes)} frames, kept {kept}, skipped {len(hashes) - kept}, "
          f"{os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    outdir = sys.argv[1] if len(sys.argv) > 1 else "public/demo"
    os.makedirs(outdir, exist_ok=True)
    for name, spec in VIDEOS.items():
        render(name, spec, outdir)
