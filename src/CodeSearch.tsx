import { Icon } from "./Workspace";
import { useState } from "react";
import { graphFact, type Fact } from "./questions";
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
  const [fact, setFact] = useState<Fact>();
  const [last, setLast] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(file: string, explain: boolean, query = question) {
    if (!query.trim() || busy) return;
    setQuestion(query);
    setFact(undefined);
    setPreview(undefined);
    setError("");
    if (graph.definitions) {
      const word = query
        .trim()
        .replace(/^where is /i, "")
        .replace(/\?$/, "")
        .toLowerCase();
      const defs = graph.definitions.filter(
        (d) => d.name.toLowerCase() === word,
      );
      if (defs.length) {
        setFact({
          text: defs
            .map((d) => d.kind + " " + d.name + " · " + d.file + " L" + d.line)
            .join(" · "),
          files: [...new Set(defs.map((d) => d.file))],
        });
        select(defs[0].file);
        return;
      }
    }
    if (explain) {
      const local = graphFact(graph, query, file);
      if (local) {
        setFact(local);
        if (local.files.length === 1) select(local.files[0]);
        setLast((query + " " + local.text).slice(0, 750));
        return;
      }
      if (!id || !ai) {
        setError(
          graph.definitions
            ? "Try an exact symbol name or one of the graph questions. Free-form AI is disabled in this demo."
            : id
              ? "Set OPENROUTER_KEY and restart for code explanations. Local search still works."
              : "Analyze a public repository for source questions. The demo supports import counts and cycles.",
        );
        return;
      }
    }

    setBusy(true);
    setError("");
    try {
      const results = await post<Results>("search", {
        id,
        file,
        question: query,
        previous: explain && !preview ? last : "",
        explain,
      });
      setPreview({ question: query, file, results });
      if (results.claims?.length)
        setLast(
          (query + " " + results.claims.map((c) => c.text).join(" ")).slice(
            0,
            750,
          ),
        );
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }
  const { matches = [], claims } = preview?.results ?? {};
  return (
    <section className="research" aria-label="Code search">
      <div className="railtitle">
        <Icon name="Spark" />
        Ask RepoAtlas <span>{!id ? "Demo" : ai ? "AI enabled" : "Local"}</span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(active, true);
        }}
      >
        <input
          onFocus={(e) => {
            if (fact || preview) e.target.select();
          }}
          aria-label="Search source"
          disabled={busy}
          placeholder={
            graph.definitions
              ? "Find a symbol or ask about imports…"
              : "Ask about this codebase…"
          }
          maxLength={500}
          value={question}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              run(active, true);
            }
          }}
          onChange={(e) => {
            setQuestion(e.target.value);
            setFact(undefined);
            setPreview(undefined);
            setError("");
          }}
        />
        <button className="primary" disabled={busy || !question.trim()}>
          Ask
        </button>
        {id && (
          <button
            type="button"
            disabled={busy || !question.trim()}
            onClick={() => run(active, false)}
          >
            Search code
          </button>
        )}
        {(preview || fact || last) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setFact(undefined);
              setPreview(undefined);
              setQuestion("");
              setLast("");
              setError("");
            }}
          >
            Clear
          </button>
        )}
      </form>
      {!preview && !fact && !busy && (
        <div className="prompts">
          {[
            ...(graph.definitions
              ? [
                  graph.name.endsWith("thesis")
                    ? "Where is predict_mastery?"
                    : "Where is graphFact?",
                ]
              : []),
            "Most imported file?",
            "Any cycles?",
            ...(graph.resources?.some((r) => r.kind === "ML")
              ? ["Where is ML implemented?"]
              : []),
            ...(id ? ["How does this project work?"] : []),
          ].map((q) => (
            <button
              key={q}
              disabled={busy}
              onClick={() => run(active, true, q)}
            >
              {q}
            </button>
          ))}
        </div>
      )}
      {graph.definitions && (
        <small>
          Pinned snapshot · Graph and symbol lookup run in your browser. AI is
          off.
        </small>
      )}
      {ai && !preview && !fact && (
        <small>
          Graph facts and Search code run locally. Other questions may send your
          question, selected path, prior exchange, up to 12 candidates and 4
          retrieved excerpts to OpenRouter. Charges may apply.
        </small>
      )}
      {fact && (
        <div className="claims" role="status">
          <p>
            <small className="origin">Local · Repository graph</small>
            <strong>{fact.text}</strong>
          </p>
          {fact.files.map((f) => (
            <button key={f} type="button" onClick={() => select(f)}>
              {f}
            </button>
          ))}
          {graph.omitted > 0 && (
            <p>
              {graph.omitted} eligible {graph.omitted === 1 ? "file" : "files"}{" "}
              skipped.
            </p>
          )}
        </div>
      )}
      {busy && <p role="status">Searching…</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          <small className="origin">
            {[
              preview.results.source === "cache"
                ? "Cached AI"
                : claims
                  ? "AI"
                  : "Local search",
              preview.results.intent,
              preview.results.model,
              preview.results.fallback ? "fallback" : null,
              preview.results.retrieval,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {preview.results.notice && (
            <p role="status">{preview.results.notice}</p>
          )}
          {claims ? (
            <div className="claims">
              <h3>Answer · Check the cited lines</h3>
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
                    Send your question, selected path and up to {matches.length}{" "}
                    candidates to OpenRouter. Chat may use four excerpts from
                    anywhere in this scan’s vector index. Charges may apply.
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
              <details
                key={source.path + ":" + source.start}
                open={!claims && i === 0}
              >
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
