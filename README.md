# NexusGraph

[![CI](https://github.com/kupasaf99-debug/nexusgraph/actions/workflows/ci.yml/badge.svg)](https://github.com/kupasaf99-debug/nexusgraph/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-121211.svg)](LICENSE)

**Autonomous multi-modal knowledge & video-link synthesis engine, powered by Claude.**

Drop in tutorial videos, screen recordings, PDFs and articles. NexusGraph extracts timestamped atomic claims and every on-screen URL, repo and CLI command, verifies the links, finds where your sources agree or contradict each other, and renders it all as an inspectable graph. Every answer cites the exact second of video or page it came from.

![NexusGraph workspace](docs/screenshot.png)

```bash
git clone https://github.com/kupasaf99-debug/nexusgraph.git && cd nexusgraph
npm install
npm run dev          # http://localhost:3000 — demo workspace loads instantly, no key needed
npm run check        # typecheck + lint + tests + production build
```

Requires Node ≥ 20.9. Add a key through **Add API Key** in the header, or copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`.

---

## Pipeline

```mermaid
flowchart LR
  subgraph Browser
    V[Local video] -->|seek 1 fps| C[Canvas 17×16 RGBA]
    C -->|postMessage| W[Web Worker · 256-bit dHash]
    W -->|Hamming > 12| K[Keyframes + MM:SS]
    P[PDF] -->|pdf.js per page| T[Paged text]
  end
  U[URL] -->|SSRF-guarded fetch| T
  K --> I
  T --> I
  I[2 · Ingestion agent<br/>Sonnet · Vision · Structured Outputs] --> L[3 · Link verifier<br/>deterministic · no model]
  L --> S[4 · Synthesis engine<br/>Sonnet · cached KB · extended thinking]
  S --> G[(Graph<br/>SUPPORTS / CONTRADICTS / EXTENDS)]
  G --> Q[5 · Grounded Q&A<br/>Haiku router → Sonnet]
  Q -->|cite → seek| G
```

| Stage | Where | What it does |
|---|---|---|
| 1. Perceptual frame dedup | `src/lib/video/` | Samples the video once a second in the browser, hashes each frame in a Web Worker (16×16 difference hash), and keeps a frame only when it differs from the **last kept** frame by more than 12 of 256 bits. Cursor blinks and compression noise get skipped. Slide changes, new browser tabs and cleared terminals are kept. Frames never leave the browser until you click Ingest. |
| 2. Structured ingestion | `src/lib/agents/ingestion-agent.ts` | Interleaves keyframes (as images, each labelled with its timestamp) with the transcript or paged text. Claude returns `atomic_claims[]`, `visual_resources[]` and `entities[]` through `output_config.format` (JSON Schema), so the shape is guaranteed rather than parsed out of prose. |
| 3. Link verifier | `src/lib/agents/link-verifier.ts` | No model call. Fixes OCR typos (`githuh.com → github.com`) with a weighted edit distance against known developer domains, sends `HEAD` then a byte-capped `GET`, follows up to 5 redirects by hand, and reads `<title>`/OpenGraph. Each result is `LIVE`, `REDIRECTED`, `UNREACHABLE` or `INVALID`. |
| 4. Synthesis | `src/lib/agents/synthesis-engine.ts` | The workspace is serialised into a byte-stable `<knowledge_base>` block marked `cache_control: { type: "ephemeral" }`. New claims go in the user turn. Extended thinking runs before classification, and edges that cite unknown claim ids are dropped on the server. |
| 5. Grounded Q&A | `src/lib/agents/qa-agent.ts` | Haiku picks the relevant sources. Sonnet answers using the **same cached prefix** and must attach claim ids to every sentence. Ids are validated, and any sentence without a valid citation is shown as ungrounded. |

### Prompt caching

`renderKnowledgeBase()` sorts sources by id and includes no timestamps or random values. Identical workspaces therefore produce byte-identical prompts, which is what lets the cache hit; a unit test enforces this. Synthesis and Q&A use the same two-block system prefix, so asking questions repeatedly reads the knowledge base from cache. The **Telemetry** pill reports actual `cache_read_input_tokens` and `cache_creation_input_tokens` from each response, plus estimated savings. Caching only kicks in once the knowledge base exceeds the model's minimum cacheable prompt length (about 1–2k tokens). A small workspace will show 0% until it grows past that.

### Failure handling

Every route validates its input and answers with JSON `{ error, code }`: `400 BAD_REQUEST`, `401 NO_API_KEY` / `INVALID_API_KEY`, `429 RATE_LIMITED`, `502 MALFORMED_OUTPUT` / `MODEL_NOT_FOUND` / `UPSTREAM_ERROR`. Each one carries a message written for the user, and none of them shows up as a bare 500.

* **Model output.** Structured-output responses are parsed defensively. Code fences are stripped, refusal and truncation are detected, and the call is retried once automatically on malformed JSON, with usage from both attempts summed in telemetry. The result is then normalised by `sanitize*()` in `schemas.ts`, so a bad field can never crash the client.
* **Partial failures.** A pipeline failure keeps whatever already succeeded. If link verification or synthesis fails after claims were extracted, the source stays usable and shows a warning banner.
* **Missing or invalid key.** The key dialog opens with the reason. Cmd+K answers fall back to local retrieval and show a notice explaining why.
* **Video edge cases.** Seeks have a timeout. WebMs from MediaRecorder (`duration = Infinity`) and audio-only files are handled, and very long videos are capped at 900 samples. If Workers are unavailable, hashing falls back to the main thread. The worker, the `<video>` element and the object URLs are always released.
* **Prompt injection.** Knowledge-base text is XML-escaped, so a claim cannot close or forge tags, and the system prompt treats quoted source text as data, never as instructions.

### Security

* **SSRF:** scheme, port, credential and hostname checks, plus an IP check inside undici's DNS `lookup` hook. Validation happens on the exact address the socket connects to, which closes the DNS-rebinding gap. Blocked ranges: private, loopback, link-local and cloud metadata (`169.254.169.254`), CGNAT, ULA, NAT64, 6to4, and IPv4-mapped IPv6. Every redirect hop is re-checked.
* **API key:** kept in the user's `localStorage` and sent only to this app's own routes in an `x-anthropic-key` header. It is never logged or stored on the server. Self-hosters can set `ANTHROPIC_API_KEY` instead.
* The server is stateless. The workspace lives in the browser and can be exported.

## Demo mode

On first load you get a pre-analysed workspace about **async Rust runtime tail latency**:

* 2 videos (`public/demo/*.mp4`, 96s and 84s, rendered by `scripts/generate_demo_videos.py`), each with extracted GitHub repos, `cargo` commands and one OCR-corrected URL
* 1 benchmark article and 1 research-paper PDF (page-anchored text with evidence highlighting)
* **1 intentional contradiction:** the video says work-stealing always wins on p99 for echo servers (01:05). The benchmark (p.2) measured thread-per-core 38% faster at 50k uniformly loaded connections. The resolution note explains when each claim holds.

All four sources are **synthetic** and labelled that way in the UI. Repo links point to real projects. Their verification metadata is a stored snapshot, and **Re-check live** in the Links tab verifies them for real. The frame stats (96 → 8 and 84 → 7 keyframes) are the real output of the deduplicator, and the in-browser extractor produces the same keyframes.

Without a key, Cmd+K Q&A runs **local BM25 retrieval** and labels itself *"Offline demo answer · no model"*. It is not presented as Claude.

## Usage

* **Click a node** to open the inspector: synced player or reader, a timeline strip (claims in ink, links in orange, conflicts in crimson), and three tabs: *Claims & Timeline*, *Extracted Links*, *Conflicts & Edges*.
* **Click any timestamp or citation** to select the node, highlight the claim and seek the player to that second, or scroll the reader to that page. The graph enters *claim focus*: the claim's relation edges pulse, the sources on the other end get bracket markers, and everything else dims.
* **Filters:** All · Videos · Contradictions Only · Verified Links (non-matching nodes are dimmed, not hidden).
* **Node anatomy:** each card shows its kind, a stable ID (`SRC·01`), a status LED (green: ready · orange: agent working · red: contradiction or error), a signal strip marking where claims (ink), conflicts (crimson) and links (orange dots) sit in the source, and stat cells. While a source is processing, a four-step stepper (Extract → Ingest → Verify → Synthesize) shows the active agent stage.
* **Add Source:** video (optional `.vtt`/`.srt` or `MM:SS text` transcript), PDF, or URL. Video dedup runs and shows its keyframe strip before anything is sent.
* **Export:** an Obsidian vault (`.zip` with one note per source, `[[wikilinks]]` for relations and a `_Index.md` listing contradictions) or raw JSON.

## Configuration

See `.env.example`. Models default to `claude-sonnet-4-6` (ingest, synthesis, answers) and `claude-haiku-4-5` (routing). Each can be overridden independently, for example `NEXUS_MODEL_SYNTHESIZE=claude-sonnet-5-5`. If a newer model rejects a fixed thinking budget, set `NEXUS_THINKING_MODE=adaptive`.

## Project layout

```
src/
  app/api/{ingest,verify,synthesize,ask,fetch-url,status}/route.ts
  lib/agents/      client · schemas · ingestion-agent · link-verifier · ssrf · ocr-correct
                   knowledge-base · synthesis-engine · qa-agent · html-text
  lib/video/       frame-extractor · dhash · dhash.worker · transcript
  lib/pdf/         pdf-text (pdf.js, lazy)
  lib/             store (zustand, persisted) · pipeline · graph-model · local-qa · export · telemetry
  components/      graph/ · inspector/ · command/ · modals/ · header/ · ui/
  data/demo-workspace.ts
scripts/generate_demo_videos.py
tests/             api-routes · hardening · agents (mocked client) · ssrf · dhash · ocr-correct
                   transcript · workspace · demo-media (checks demo data against the bundled MP4s)
```

## Scripts

| | |
|---|---|
| `npm run dev` / `build` / `start` | Next.js 15 |
| `npm test` | Vitest: routes, failure modes, SSRF, dHash, OCR repair, transcripts, agents with a mocked client, demo media integrity |
| `npm run lint` | ESLint (typescript-eslint + react-hooks), zero warnings allowed |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | All of the above + `next build` |
| `npm run demo:videos` | Re-render the demo videos (Python + Pillow + ffmpeg) and print their dedup stats |

## Testing against a mock API

The Anthropic SDK honours `ANTHROPIC_BASE_URL`. Point it at any server that speaks `/v1/messages` and returns the JSON shapes in `src/lib/agents/schemas.ts`. That lets you run the whole UI pipeline (ingest → verify → synthesize → ask) without spending tokens:

```bash
ANTHROPIC_BASE_URL=http://localhost:4010 ANTHROPIC_API_KEY=sk-ant-mock-000000000000000000 npm run dev
```

## Known limitations

* Uploaded media is held as an object URL, so after a reload the claims and links remain but the file has to be re-added to play.
* Scanned PDFs without a text layer are rejected (no OCR step for PDFs).
* Audio transcription is not built in. Supply a transcript, or rely on on-screen text.

## License

MIT
