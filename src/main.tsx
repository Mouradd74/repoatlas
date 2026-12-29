import { useState } from "react";
import { createRoot } from "react-dom/client";
import { impact, type Graph } from "./graph";
import { sample } from "./sample";
import { MapView } from "./MapView";
import "./style.css";

type Session = { graph: Graph; id: string; ai: boolean };
const demo = { graph: sample, id: "", ai: false };
async function post<T>(route: string, body: unknown): Promise<T> {
  const response = await fetch("/api/" + route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 429)
    throw Error("Too many requests. Try again in a minute.");
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function Assistant({ id, ai }: Session) {
  const [output, setOutput] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <h3>Ask the graph</h3>
      {ai ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const question = new FormData(e.currentTarget).get("question");
            setBusy(true);
            try {
              setOutput(
                (await post<{ answer: string }>("ask", { id, question }))
                  .answer,
              );
            } catch (err) {
              setOutput(String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="Question"
            name="question"
            placeholder="Which files are central?"
            required
            maxLength={500}
          />
          <p>
            Shares paths, import links and your question with OpenRouter.
            Charges may apply.
          </p>
          <button disabled={busy}>
            {busy ? "Thinking…" : "Ask OpenRouter"}
          </button>
          <p role="status">{output}</p>
        </form>
      ) : (
        <p>
          {id
            ? "Set OPENROUTER_KEY and restart to enable questions."
            : "Analyze a public repository to ask questions about its imports."}
        </p>
      )}
    </>
  );
}

function Explorer(session: Session) {
  const { graph } = session;
  const [active, select] = useState(graph.files[0]),
    [filter, search] = useState("");
  const affected = impact(graph.edges, active);
  const imports = graph.edges.filter((e) => e.from === active);
  const source =
    "https://github.com/" +
    graph.name +
    "/blob/" +
    graph.sha +
    "/" +
    active.split("/").map(encodeURIComponent).join("/");
  return (
    <>
      <div className="summary">
        <strong>{graph.name}</strong>
        <span>
          {graph.files.length} files · {graph.edges.length} links{" "}
          {graph.omitted > 0 && " · " + graph.omitted + " skipped"}
        </span>
      </div>
      <main>
        <aside>
          <h3>Files</h3>
          <input
            type="search"
            aria-label="Filter files"
            placeholder="Filter files…"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <nav>
            {graph.files
              .filter((f) => f.toLowerCase().includes(filter.toLowerCase()))
              .map((f) => (
                <button
                  key={f}
                  aria-pressed={f === active}
                  onClick={() => select(f)}
                >
                  {f}
                </button>
              ))}
          </nav>
        </aside>
        <MapView graph={graph} active={active} select={select} />
        <aside>
          <h3>Selected file</h3>
          <strong>{active}</strong>
          <h3>Imports · {imports.length}</h3>
          {imports.map((e) => (
            <div className="row" key={e.to}>
              <button onClick={() => select(e.to)}>{e.to}</button>
              {graph.sha && (
                <a
                  href={source + "#L" + e.line}
                  target="_blank"
                  rel="noreferrer"
                >
                  L{e.line} ↗
                </a>
              )}
            </div>
          ))}
          <h3>Potential impact · {affected.length}</h3>
          <p>Direct and indirect importers</p>
          {affected.map((f) => (
            <button key={f} onClick={() => select(f)}>
              {f}
            </button>
          ))}
          <hr />
          <Assistant {...session} />
        </aside>
      </main>
    </>
  );
}

function App() {
  const [session, set] = useState(demo),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  return (
    <>
      <header>
        <b>◈</b> RepoAtlas <span>Dependency explorer</span>
        <a href="https://github.com/Mouradd74/repoatlas">GitHub ↗</a>
      </header>
      <form
        className="bar"
        onSubmit={async (e) => {
          e.preventDefault();
          const repo = new FormData(e.currentTarget).get("repo");
          wait(true);
          warn("");
          try {
            set(await post<Session>("map", { repo }));
          } catch (err) {
            warn(String(err));
          } finally {
            wait(false);
          }
        }}
      >
        <input
          name="repo"
          aria-label="Public GitHub repository"
          placeholder="github.com/owner/repository or owner/repo"
          required
          defaultValue="Mouradd74/repoatlas"
        />
        <button disabled={busy} className="primary">
          {busy ? "Mapping…" : "Analyze →"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            set(demo);
            warn("");
          }}
        >
          Demo
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <Explorer key={session.id} {...session} />
      <footer>
        Static relative imports only · Up to 60 JS/TS files, 64 KB each · Select
        a file to trace its connections
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
