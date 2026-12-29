import { useState } from "react";
import { post } from "./api";
import { permalink, type Results } from "./evidence";
import type { Graph } from "./graph";

type Props = {
  graph: Graph;
  id: string;
  ai: boolean;
  active: string;
  select: (file: string) => void;
};
type Preview = { question: string; file: string; results: Results };

export function CodeSearch({ graph, id, ai, active, select }: Props) {
  const [question, setQuestion] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(file: string, explain: boolean) {
    setBusy(true);
    setError("");
    try {
      const results = await post<Results>("search", {
        id,
        file,
        question,
        explain,
      });
      setPreview({ question, file, results });
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }
  const { matches = [], claims } = preview?.results ?? {};
  return (
    <section className="research" aria-label="Code search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(active, false);
        }}
      >
        <input
          aria-label="Search source"
          disabled={busy}
          placeholder="Search code locally · How are imports resolved?"
          maxLength={500}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            setPreview(undefined);
            setError("");
          }}
        />
        <button disabled={busy || !question.trim()}>Search code</button>
        {preview && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPreview(undefined);
              setError("");
            }}
          >
            Close
          </button>
        )}
      </form>
      {busy && <p role="status">Searching…</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          {claims ? (
            <div className="claims">
              <h3>AI explanation · Check the cited lines</h3>
              {!claims.length && (
                <p>These excerpts don’t contain enough evidence to answer.</p>
              )}
              {claims.map((claim, i) => (
                <p key={i}>
                  {claim.text}{" "}
                  {claim.references.map((n) => (
                    <a
                      key={n}
                      href={permalink(graph, matches[n - 1])}
                      target="_blank"
                      rel="noreferrer"
                      title={matches[n - 1].path}
                    >
                      [{n}]{" "}
                    </a>
                  ))}
                </p>
              ))}
            </div>
          ) : (
            <>
              <p>
                {matches.length} local candidates · Includes fallback context
                when keywords are missing. Selected file at search time:{" "}
                {preview.file}
              </p>
              {ai && matches.length > 0 ? (
                <div className="consent">
                  <p>
                    Send your question and all {matches.length} excerpts below
                    to OpenRouter for semantic ranking and explanation. Charges
                    may apply.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(preview.file, true)}
                  >
                    Explain with OpenRouter
                  </button>
                </div>
              ) : null}
              {!ai && (
                <p>Set OPENROUTER_KEY and restart to enable AI explanations.</p>
              )}
            </>
          )}
          <div className="sources">
            {matches.map((source, i) => (
              <details key={source.path + ":" + source.start} open={i === 0}>
                <summary>
                  [{i + 1}] {source.path} · L{source.start}–{source.end}
                </summary>
                <pre>
                  <code>{source.text}</code>
                </pre>
                <a
                  href={permalink(graph, source)}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on GitHub ↗
                </a>
                <button
                  type="button"
                  onClick={() => {
                    select(source.path);
                    document
                      .querySelector("main")
                      ?.scrollIntoView({ block: "nearest" });
                  }}
                >
                  Select in graph
                </button>
              </details>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
