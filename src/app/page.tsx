"use client";
import dynamic from "next/dynamic";

/** The workspace lives in localStorage, so the app renders client-only (no hydration mismatch). */
const App = dynamic(() => import("@/components/App"), {
  ssr: false,
  loading: () => (
    <div className="boot">
      <span className="logo-mark" />
      <span className="mono muted">Loading workspace…</span>
    </div>
  ),
});

export default function Page() {
  return <App />;
}
