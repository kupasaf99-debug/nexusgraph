/**
 * Graph export: Obsidian vault (.zip of linked Markdown notes) and raw JSON.
 * Includes a tiny STORE-only ZIP writer so there is no extra dependency.
 */
import { anchorLabel, KIND_LABEL } from "./format";
import type { Relation, Source, Workspace } from "./types";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; content: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

export function noteName(s: Source): string {
  return s.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

function relationLine(r: Relation, ws: Workspace, perspective: string): string {
  const otherId = r.fromSourceId === perspective ? r.toSourceId : r.fromSourceId;
  const other = ws.sources.find((s) => s.id === otherId);
  const mine = ws.sources.find((s) => s.id === perspective)?.claims.find((c) => c.id === (r.fromSourceId === perspective ? r.fromClaimId : r.toClaimId));
  const theirs = other?.claims.find((c) => c.id === (r.fromSourceId === perspective ? r.toClaimId : r.fromClaimId));
  if (!other || !mine || !theirs) return "";
  const lines = [
    `- **${r.type}** [[${noteName(other)}]] (${anchorLabel(theirs.anchor)})`,
    `  - here (${anchorLabel(mine.anchor)}): ${mine.text}`,
    `  - there: ${theirs.text}`,
    `  - why: ${r.rationale}`,
  ];
  if (r.conflictResolutionNote) lines.push(`  - resolution: ${r.conflictResolutionNote}`);
  return lines.join("\n");
}

export function toObsidian(ws: Workspace): { name: string; content: string }[] {
  const folder = ws.title.replace(/[\\/:*?"<>|]/g, " ").trim() || "NexusGraph";
  const files = ws.sources
    .filter((s) => s.status === "ready")
    .map((s) => {
      const rels = ws.relations.filter((r) => r.fromSourceId === s.id || r.toSourceId === s.id);
      const body = [
        "---",
        `type: ${s.kind}`,
        s.origin ? `origin: "${s.origin}"` : null,
        s.author ? `author: "${s.author}"` : null,
        `claims: ${s.claims.length}`,
        `links: ${s.resources.length}`,
        s.synthetic ? "synthetic: true" : null,
        `tags: [nexusgraph, ${s.kind}]`,
        "---",
        "",
        `# ${s.title}`,
        "",
        s.summary ?? "",
        "",
        "## Claims",
        ...s.claims.map((c) => `- \`${anchorLabel(c.anchor)}\` ${c.text}\n  > ${c.evidenceQuote}`),
        "",
        "## Extracted resources",
        ...s.resources.map((r) => {
          const url = r.link?.finalUrl ?? r.ocrCorrectedUrl;
          const status = r.link ? ` · ${r.link.status}` : "";
          return `- \`${anchorLabel(r.anchor)}\` ${url ? `[${r.label}](${url})` : `\`${r.label}\``}${status}`;
        }),
        "",
        "## Relations",
        ...rels.map((r) => relationLine(r, ws, s.id)).filter(Boolean),
        "",
      ]
        .filter((l) => l !== null)
        .join("\n");
      return { name: `${folder}/${noteName(s)}.md`, content: body };
    });

  const conflicts = ws.relations.filter((r) => r.type === "CONTRADICTS");
  files.push({
    name: `${folder}/_Index.md`,
    content: [
      `# ${ws.title}`,
      "",
      "## Sources",
      ...ws.sources.map((s) => `- [[${noteName(s)}]] · ${KIND_LABEL[s.kind]}`),
      "",
      `## Contradictions (${conflicts.length})`,
      ...conflicts.map((r) => {
        const a = ws.sources.find((s) => s.id === r.fromSourceId);
        const b = ws.sources.find((s) => s.id === r.toSourceId);
        return `- [[${a ? noteName(a) : "?"}]] ⟷ [[${b ? noteName(b) : "?"}]]: ${r.conflictResolutionNote ?? r.rationale}`;
      }),
      "",
      "_Exported from NexusGraph._",
    ].join("\n"),
  });
  return files;
}

export function download(name: string, data: Uint8Array | string, type: string) {
  const blob = new Blob([typeof data === "string" ? data : (data as BlobPart)], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJson(ws: Workspace) {
  const clean = { ...ws, sources: ws.sources.map((s) => (s.mediaUrl?.startsWith("blob:") ? { ...s, mediaUrl: undefined } : s)) };
  download(`${slug(ws.title)}.nexusgraph.json`, JSON.stringify({ format: "nexusgraph/v1", exportedAt: new Date().toISOString(), workspace: clean }, null, 2), "application/json");
}

export function exportObsidian(ws: Workspace) {
  download(`${slug(ws.title)}-obsidian.zip`, zip(toObsidian(ws)), "application/zip");
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
}
