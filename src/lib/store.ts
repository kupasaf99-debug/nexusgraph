"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createDemoWorkspace } from "@/data/demo-workspace";
import type { Answer, Anchor, Citation, Entity, LinkMetadata, Relation, Source, Telemetry, UsageSample, Workspace } from "./types";

export type GraphFilter = "all" | "videos" | "contradictions" | "verified";
export type InspectorTab = "claims" | "links" | "edges";
export type Modal = null | "add" | "key" | "telemetry";

export const PIPELINE_STEPS = ["Extract", "Ingest", "Verify", "Synthesize"] as const;

export interface Job {
  stage: string;
  progress: number; // 0..1
  /** Index into PIPELINE_STEPS. */
  step: number;
}

interface SeekRequest {
  sourceId: string;
  anchor: Anchor;
  nonce: number;
}

interface State {
  workspace: Workspace;
  telemetry: Telemetry;
  selectedSourceId: string | null;
  highlightedClaimId: string | null;
  highlightedResourceId: string | null;
  filter: GraphFilter;
  tab: InspectorTab;
  modal: Modal;
  modalReason: string | null;
  seek: SeekRequest | null;
  jobs: Record<string, Job>;
  answer: Answer | null;
  hasKey: boolean;

  loadDemo: () => void;
  select: (sourceId: string | null) => void;
  setFilter: (f: GraphFilter) => void;
  setTab: (t: InspectorTab) => void;
  openModal: (m: Modal, reason?: string) => void;
  focusAnchor: (sourceId: string, anchor: Anchor, opts?: { claimId?: string; resourceId?: string; tab?: InspectorTab }) => void;
  focusCitation: (c: Citation) => void;
  focusClaim: (claimId: string) => void;
  upsertSource: (s: Source) => void;
  patchSource: (id: string, patch: Partial<Source>) => void;
  removeSource: (id: string) => void;
  addRelations: (rels: Relation[]) => void;
  addEntities: (ents: Entity[]) => void;
  updateLink: (sourceId: string, resourceId: string, link: LinkMetadata, url?: string) => void;
  setJob: (sourceId: string, job: Job | null) => void;
  recordUsage: (samples: UsageSample[]) => void;
  recordFrames: (sampled: number, kept: number) => void;
  setAnswer: (a: Answer | null) => void;
  setHasKey: (v: boolean) => void;
}

const emptyTelemetry = (ws?: Workspace): Telemetry => {
  const frames = (ws?.sources ?? []).reduce(
    (acc, s) => ({ sampled: acc.sampled + (s.frameStats?.sampled ?? 0), kept: acc.kept + (s.frameStats?.kept ?? 0) }),
    { sampled: 0, kept: 0 },
  );
  return { samples: [], framesSampled: frames.sampled, framesKept: frames.kept };
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      workspace: createDemoWorkspace(),
      telemetry: emptyTelemetry(createDemoWorkspace()),
      selectedSourceId: null,
      highlightedClaimId: null,
      highlightedResourceId: null,
      filter: "all",
      tab: "claims",
      modal: null,
      modalReason: null,
      seek: null,
      jobs: {},
      answer: null,
      hasKey: false,

      loadDemo: () => {
        const own = get().workspace.sources.filter((s) => !s.synthetic).length;
        if (own > 0 && typeof window !== "undefined" && !window.confirm(`Replace your workspace (${own} added source${own > 1 ? "s" : ""}) with the demo? Export it first if you want to keep it.`)) return;
        for (const s of get().workspace.sources) if (s.mediaUrl?.startsWith("blob:")) URL.revokeObjectURL(s.mediaUrl);
        const ws = createDemoWorkspace();
        set({
          workspace: ws,
          telemetry: { ...emptyTelemetry(ws), samples: get().telemetry.samples },
          selectedSourceId: null,
          highlightedClaimId: null,
          answer: null,
          filter: "all",
        });
      },
      select: (sourceId) => set({ selectedSourceId: sourceId, highlightedClaimId: null, highlightedResourceId: null }),
      setFilter: (filter) => set({ filter }),
      setTab: (tab) => set({ tab }),
      openModal: (modal, reason) => set({ modal, modalReason: reason ?? null }),

      focusAnchor: (sourceId, anchor, opts = {}) =>
        set({
          selectedSourceId: sourceId,
          highlightedClaimId: opts.claimId ?? null,
          highlightedResourceId: opts.resourceId ?? null,
          tab: opts.tab ?? (opts.resourceId ? "links" : "claims"),
          seek: { sourceId, anchor, nonce: Date.now() + Math.random() },
        }),
      focusCitation: (c) => get().focusAnchor(c.sourceId, c.anchor, { claimId: c.claimId, resourceId: c.resourceId }),
      focusClaim: (claimId) => {
        const claim = get().workspace.sources.flatMap((s) => s.claims).find((c) => c.id === claimId);
        if (claim) get().focusAnchor(claim.sourceId, claim.anchor, { claimId, tab: "claims" });
      },

      upsertSource: (s) =>
        set((st) => {
          const exists = st.workspace.sources.some((x) => x.id === s.id);
          const sources = exists ? st.workspace.sources.map((x) => (x.id === s.id ? s : x)) : [...st.workspace.sources, s];
          return { workspace: { ...st.workspace, sources, demo: st.workspace.demo && s.synthetic } };
        }),
      patchSource: (id, patch) =>
        set((st) => ({
          workspace: { ...st.workspace, sources: st.workspace.sources.map((x) => (x.id === id ? { ...x, ...patch } : x)) },
        })),
      removeSource: (id) =>
        set((st) => {
          const victim = st.workspace.sources.find((s) => s.id === id);
          if (victim?.mediaUrl?.startsWith("blob:")) URL.revokeObjectURL(victim.mediaUrl);
          return {
          workspace: {
            ...st.workspace,
            sources: st.workspace.sources.filter((s) => s.id !== id),
            relations: st.workspace.relations.filter((r) => r.fromSourceId !== id && r.toSourceId !== id),
          },
          selectedSourceId: st.selectedSourceId === id ? null : st.selectedSourceId,
          };
        }),
      addRelations: (rels) => set((st) => ({ workspace: { ...st.workspace, relations: [...st.workspace.relations, ...rels] } })),
      addEntities: (ents) =>
        set((st) => {
          const byName = new Map(st.workspace.entities.map((e) => [e.name.toLowerCase(), { ...e, sourceIds: [...e.sourceIds] }]));
          for (const e of ents) {
            const hit = byName.get(e.name.toLowerCase());
            if (hit) hit.sourceIds = [...new Set([...hit.sourceIds, ...e.sourceIds])];
            else byName.set(e.name.toLowerCase(), e);
          }
          return { workspace: { ...st.workspace, entities: [...byName.values()] } };
        }),
      updateLink: (sourceId, resourceId, link, url) =>
        set((st) => ({
          workspace: {
            ...st.workspace,
            sources: st.workspace.sources.map((s) =>
              s.id !== sourceId
                ? s
                : {
                    ...s,
                    resources: s.resources.map((r) =>
                      r.id === resourceId ? { ...r, link, ocrCorrectedUrl: url ?? r.ocrCorrectedUrl } : r,
                    ),
                  },
            ),
          },
        })),
      setJob: (sourceId, job) =>
        set((st) => {
          const jobs = { ...st.jobs };
          if (job) jobs[sourceId] = job;
          else delete jobs[sourceId];
          return { jobs };
        }),
      recordUsage: (samples) => set((st) => ({ telemetry: { ...st.telemetry, samples: [...st.telemetry.samples, ...samples].slice(-500) } })),
      recordFrames: (sampled, kept) =>
        set((st) => ({
          telemetry: { ...st.telemetry, framesSampled: st.telemetry.framesSampled + sampled, framesKept: st.telemetry.framesKept + kept },
        })),
      setAnswer: (answer) => set({ answer }),
      setHasKey: (hasKey) => set({ hasKey }),
    }),
    {
      name: "nexusgraph.workspace.v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Reject corrupt or foreign persisted state instead of crashing on it.
      merge: (persisted, current) => {
        const p = persisted as Partial<Pick<State, "workspace" | "telemetry">> | undefined;
        const ok =
          !!p?.workspace &&
          Array.isArray(p.workspace.sources) &&
          Array.isArray(p.workspace.relations) &&
          p.workspace.sources.every((s) => s && typeof s.id === "string" && Array.isArray(s.claims) && Array.isArray(s.resources));
        if (!ok) return current;
        const telemetry = p.telemetry && Array.isArray(p.telemetry.samples) ? p.telemetry : current.telemetry;
        return { ...current, workspace: { ...p.workspace!, entities: p.workspace!.entities ?? [] }, telemetry };
      },
      partialize: (st) => ({
        // Object URLs for uploaded media die with the tab; drop them, keep everything else.
        workspace: {
          ...st.workspace,
          sources: st.workspace.sources
            .filter((s) => s.status !== "processing")
            .map((s) => (s.mediaUrl?.startsWith("blob:") ? { ...s, mediaUrl: undefined } : s)),
        },
        telemetry: st.telemetry,
      }),
    },
  ),
);

export function sourceById(ws: Workspace, id: string | null | undefined): Source | undefined {
  return id ? ws.sources.find((s) => s.id === id) : undefined;
}
