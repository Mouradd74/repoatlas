import { useEffect, useState } from "react";
import "./operations.css";

type Sample = { count: number; p50: number | null; p95: number | null };
type Trace = {
  id: string;
  created: number;
  operation: string;
  status: number;
  outcome: string;
  duration: number;
  lookup: number;
  embeddings: number;
  chat: number;
  attempts: number;
};
type Report = {
  search: Sample;
  scan: Sample;
  asks: number;
  fallbacks: number;
  retries: number;
  lexical: number;
  outcomes: Record<string, number>;
  budget: {
    calls: number;
    tokens: number;
    missing_tokens: number;
    total: number;
    limit: number;
    reported: number;
    held: number;
    legacy: number;
  };
  recent: Trace[];
};
const labels: Record<string, string> = {
  ai: "AI",
  cache: "Cached",
  local: "Local",
  limited: "Rate limit",
  blocked: "Safety block",
  local_fallback: "Local fallback",
  budget: "Budget limit",
  ok: "Scan",
  error: "Error",
};
const ms = (v: number | null) =>
  v === null
    ? "—"
    : v < 1000
      ? v.toFixed(1) + " ms"
      : (v / 1000).toFixed(2) + " s";
const usd = (v: number) => "$" + v.toFixed(4);
function Stats({ data: d }: { data: Report }) {
  const b = d.budget;
  const failed = (d.outcomes.error ?? 0) + (d.outcomes.limited ?? 0);
  return (
    <>
      <h3>Last 24 hours</h3>
      {!d.recent.length ? (
        <p>
          No requests yet. Run Search code or analyze a repository to record
          one.
        </p>
      ) : (
        <dl>
          <dt>Search requests</dt>
          <dd>{d.search.count}</dd>
          <dt>Median latency</dt>
          <dd>{ms(d.search.p50)}</dd>
          <dt>95th percentile</dt>
          <dd>{ms(d.search.p95)}</dd>
          <dt>Scan submissions</dt>
          <dd>{d.scan.count}</dd>
          <dt>Failed or limited</dt>
          <dd>{failed}</dd>
          <dt>AI fallbacks</dt>
          <dd>{d.asks ? d.fallbacks + " / " + d.asks : "—"}</dd>
          <dt>Model retries</dt>
          <dd>{d.retries}</dd>
          <dt>Keyword fallbacks</dt>
          <dd>{d.lexical}</dd>
          <dt>Cached answers</dt>
          <dd>{d.outcomes.cache ?? 0}</dd>
        </dl>
      )}
      <h3>Today · UTC</h3>
      <dl>
        <dt>Budget used</dt>
        <dd>{usd(b.total)}</dd>
        <dt>Daily limit</dt>
        <dd>{usd(b.limit)}</dd>
      </dl>
      {b.limit > 0 ? (
        <meter
          aria-label="Daily budget used"
          min={0}
          max={b.limit}
          value={Math.min(b.total, b.limit)}
        />
      ) : null}
      {b.total >= b.limit && <p>New paid requests are paused.</p>}
      <dl>
        <dt>Reported cost</dt>
        <dd>{usd(b.reported)}</dd>
        <dt>Reserved</dt>
        <dd>{usd(b.held)}</dd>
        {b.legacy > 0 && (
          <>
            <dt>Earlier ledger</dt>
            <dd>{usd(b.legacy)}</dd>
          </>
        )}
        <dt>Provider calls</dt>
        <dd>{b.calls}</dd>
        <dt>Reported tokens</dt>
        <dd>{b.tokens.toLocaleString()}</dd>
      </dl>
      {b.missing_tokens > 0 && (
        <p>Calls without token counts · {b.missing_tokens}</p>
      )}
      {d.recent.length > 0 && <h3>Recent requests</h3>}
      {d.recent.map((t) => (
        <details key={t.id}>
          <summary>
            {labels[t.outcome] ?? t.operation} · {ms(t.duration)}
          </summary>
          <time>
            {new Date(t.created * 1000).toLocaleTimeString()} · HTTP {t.status}
          </time>
          <dl>
            <dt>Lookup</dt>
            <dd>{ms(t.lookup)}</dd>
            <dt>Vector ranking</dt>
            <dd>{ms(t.embeddings)}</dd>
            <dt>Chat</dt>
            <dd>{ms(t.chat)}</dd>
            <dt>Chat attempts</dt>
            <dd>{t.attempts}</dd>
          </dl>
          <code>{t.id}</code>
        </details>
      ))}
    </>
  );
}

export function Operations() {
  const [open, setOpen] = useState(false);
  const [version, refresh] = useState(0);
  const [data, setData] = useState<Report>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setState("loading");
    fetch("/api/operations", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const payload: Report = await r.json();
        if (
          !payload.budget ||
          !payload.search ||
          !payload.scan ||
          !Array.isArray(payload.recent)
        )
          throw Error();
        if (!controller.signal.aborted) {
          setData(payload);
          setState("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [open, version]);
  return (
    <details className="ops" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Operations</summary>
      <div className="opsControls">
        All local scans
        <button
          type="button"
          aria-disabled={state === "loading"}
          onClick={() => {
            if (state !== "loading") refresh((v) => v + 1);
          }}
        >
          {state === "error" ? "Retry" : "Refresh"}
        </button>
      </div>
      {state === "loading" && <p role="status">Loading activity…</p>}
      {state === "error" && (
        <p role="alert">Activity unavailable. Check the API and retry.</p>
      )}
      {state === "ready" && data && <Stats data={data} />}
    </details>
  );
}
