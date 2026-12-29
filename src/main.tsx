import { FileTree, Coverage } from "./Inventory";
import { Hierarchy, Infrastructure } from "./Architecture";
import { post } from "./api";
import { CodeSearch } from "./CodeSearch";
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { metrics } from "./metrics";
import { type Graph } from "./graph";
import { sample } from "./sample";
import { MapView } from "./MapView";
import "./style.css";

type Session = { graph: Graph; id: string; ai: boolean };
const demo = { graph: sample, id: "", ai: false };
function Explorer(session: Session) {
  const { graph } = session;
  const [diagram, setDiagram] = useState("Map");
  const Diagram =
    diagram === "Map"
      ? MapView
      : diagram === "Hierarchy"
        ? Hierarchy
        : Infrastructure;
  const [active, select] = useState(
      graph.files.find((f) =>
        /(^|\/)(main|app|index)\.(tsx?|jsx?|py)$/i.test(f),
      ) ?? graph.files[0],
    ),
    [filter, search] = useState("");
  const { modules, ranked, cycles } = useMemo(() => metrics(graph), [graph]);
  const { affected, direct } = modules.find((m) => m.file === active)!;
  const [view, setView] = useState<"files" | "insights">("files");
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return graph;
    const files = graph.files.filter((f) => f.toLowerCase().includes(q));
    if (!files.length) return graph;
    const allowed = new Set(files);
    return {
      ...graph,
      files,
      edges: graph.edges.filter(
        (e) => allowed.has(e.from) && allowed.has(e.to),
      ),
    };
  }, [graph, filter]);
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

      <Coverage graph={graph} />
      <CodeSearch
        {...session}
        active={active}
        select={(file) => {
          search("");
          select(file);
        }}
      />
      <div className="switch diagrams">
        {["Map", "Hierarchy", "Infrastructure"].map((name) => (
          <button
            key={name}
            aria-pressed={name === diagram}
            onClick={() => setDiagram(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <main>
        <aside>
          <div className="switch">
            <button
              aria-pressed={view === "files"}
              onClick={() => setView("files")}
            >
              Files
            </button>
            <button
              aria-pressed={view === "insights"}
              onClick={() => setView("insights")}
            >
              Insights
            </button>
          </div>
          {view === "files" ? (
            <>
              <input
                type="search"
                aria-label="Filter files"
                placeholder="Filter files…"
                value={filter}
                onChange={(e) => {
                  const q = e.target.value;
                  search(q);
                  const first = graph.files.find((f) =>
                    f.toLowerCase().includes(q.toLowerCase().trim()),
                  );
                  if (first && q) select(first);
                }}
              />
              {graph.inventory ? (
                <FileTree {...{ graph, active, select, filter }} />
              ) : (
                <nav>
                  {graph.files
                    .filter((f) =>
                      f.toLowerCase().includes(filter.toLowerCase()),
                    )
                    .map((f) => (
                      <button
                        key={f}
                        aria-pressed={f === active}
                        onClick={() => {
                          if (!visible.files.includes(f)) search("");
                          select(f);
                        }}
                      >
                        {f}
                      </button>
                    ))}
                </nav>
              )}
            </>
          ) : (
            <>
              <h3>Most imported</h3>
              <p>Direct importers per file</p>
              {ranked.length === 0 && <p>No internal imports found.</p>}
              {ranked.slice(0, 5).map((m) => (
                <button
                  className="rank"
                  key={m.file}
                  aria-pressed={active === m.file}
                  onClick={() => select(m.file)}
                >
                  <span>{m.file}</span>
                  <b>{m.direct}</b>
                </button>
              ))}
              <h3>Cycle groups · {cycles.length}</h3>
              {cycles.length === 0 && <p>No cycles in this snapshot.</p>}
              {cycles.map((group, i) => (
                <section className="cycle" key={i}>
                  <p>Group {i + 1}</p>
                  {group.map((file) => (
                    <button
                      key={file}
                      aria-pressed={active === file}
                      onClick={() => select(file)}
                    >
                      {file}
                    </button>
                  ))}
                </section>
              ))}
            </>
          )}
        </aside>
        <Diagram
          key={
            visible.files === graph.files || !visible.files.includes(active)
              ? "full"
              : "filtered-" + filter
          }
          graph={visible.files.includes(active) ? visible : graph}
          active={active}
          select={select}
        />
        <aside>
          <h3>Selected file</h3>
          <strong>{active}</strong>
          {graph.sha && (
            <p>
              <a href={source} target="_blank" rel="noreferrer">
                Open source ↗
              </a>
            </p>
          )}
          {graph.resources
            ?.filter((r) => r.file === active && r.kind === "ML")
            .map((r) => (
              <p key={r.label}>
                ML library ·{" "}
                <a
                  href={source + "#L" + r.line}
                  target="_blank"
                  rel="noreferrer"
                >
                  {r.label} ↗
                </a>
              </p>
            ))}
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
          <p>
            {direct} direct importers · {affected.length - direct} indirect only
          </p>
          {affected.map((f) => (
            <button
              key={f}
              onClick={() => {
                if (!visible.files.includes(f)) search("");
                select(f);
              }}
            >
              {f}
            </button>
          ))}
        </aside>
      </main>
    </>
  );
}

function App() {
  const [repository, edit] = useState("Mouradd74/repoatlas");
  const [stage, progress] = useState("Mapping…");
  const [session, set] = useState(demo),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  useEffect(() => {
    const match = location.hash.match(/^#scan=([a-f0-9]{32})$/);
    if (!match) return;
    wait(true);
    progress("Restoring…");
    fetch("/api/jobs/" + match[1], { signal: AbortSignal.timeout(10000) })
      .then(async (response) => {
        if (response.status !== 200)
          throw Error("Snapshot unavailable. Analyze again.");
        const restored: Session = await response.json();
        set(restored);
        edit(restored.graph.name);
      })
      .catch((e) => warn(String(e)))
      .finally(() => wait(false));
  }, []);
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
          progress("Mapping…");
          wait(true);
          warn("");
          try {
            const next = await post<Session>("map", { repo }, progress);
            set(next);
            if ("state" in next)
              history.replaceState(null, "", "#scan=" + next.id);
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
          value={repository}
          disabled={busy}
          onChange={(e) => edit(e.target.value)}
        />
        <button disabled={busy} className="primary">
          {busy ? stage : "Analyze →"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            history.replaceState(null, "", location.pathname);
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
        Static analysis · Python, JavaScript and TypeScript · Full snapshot
        counts · Filter files to focus the map
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
