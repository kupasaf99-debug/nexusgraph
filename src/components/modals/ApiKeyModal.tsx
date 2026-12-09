"use client";
import { useState } from "react";
import { getApiKey, setApiKey } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Modal } from "./Modal";

export function ApiKeyModal() {
  const close = () => useStore.getState().openModal(null);
  const reason = useStore((s) => s.modalReason);
  const setHasKey = useStore((s) => s.setHasKey);
  const [value, setValue] = useState(getApiKey() ?? "");
  const existing = getApiKey();

  return (
    <Modal title="Anthropic API Key" onClose={close} width={500}>
      {reason && <p className="notice">{reason}</p>}
      <p className="muted">
        The key is stored in this browser&apos;s localStorage and sent only to this app&apos;s own API routes, which call Anthropic. Self-hosters can set{" "}
        <code className="mono">ANTHROPIC_API_KEY</code> on the server instead.
      </p>
      <label className="field">
        <span className="eyebrow">Key</span>
        <input
          type="password"
          className="input mono"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="sk-ant-…"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="mono muted small">Without a key, Demo Mode stays fully explorable and Q&amp;A uses local retrieval.</p>
      <div className="modal-foot">
        {existing && (
          <button
            className="btn ghost"
            onClick={() => {
              setApiKey(null);
              setHasKey(false);
              close();
            }}
          >
            Remove key
          </button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!value.trim()}
          onClick={() => {
            setApiKey(value.trim());
            setHasKey(true);
            close();
          }}
        >
          Save key
        </button>
      </div>
    </Modal>
  );
}
