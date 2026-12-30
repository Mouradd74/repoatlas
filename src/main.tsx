import { Operations } from "./Operations";
import examples from "./showcase.json";
import { Icon, Jump } from "./Workspace";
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
import "./workspace.css";

type Session = { graph: Graph; id: string; ai: boolean };
const showcase = import.meta.env.MODE === "showcase";
const demo = { graph: sample, id: "", ai: false };
function Explorer(session: Session) {
  const { graph } = session;
  const [wide, focus] = useState(false),
    [hidden, collapse] = useState(false);
  const [width, size] = useState(345);
  const [scope, scopeTo] = useState(graph.files.length > 45);
  function go(file: string) {
    search("");
    select(file);
    focus(false);
  }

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
  const frame = visible.files.includes(active) ? visible : graph;
  const nearby = useMemo(() => {
    if (!scope || filter || diagram !== "Map") return frame;
    const edges = graph.edges.filter(
      (e) => e.from === active || e.to === active,
    );

    const linked = new Set([active, ...edges.flatMap((e) => [e.to, e.from])]);
    return { ...frame, files: frame.files.filter((f) => linked.has(f)), edges };
  }, [active, frame, scope, filter, graph, diagram]);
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
      <div className="toolbar">
        <button
          className="iconBtn"
          aria-label="Toggle explorer"
          aria-pressed={!hidden}
          onClick={() => {
            focus(false);
            collapse(!hidden);
          }}
        >
          <Icon name="Panel" />
        </button>
        <div className="summary">
          <strong>{graph.name}</strong>
          <span>
            {graph.files.length} files · {graph.edges.length} links
          </span>
        </div>
        <div className="switch diagrams">
          {(["Map", "Hierarchy", "Infrastructure"] as const).map((name) => (
            <button
              key={name}
              aria-pressed={name === diagram}
              onClick={() => setDiagram(name)}
            >
              <Icon name={name} />
              {name}
            </button>
          ))}
        </div>
        <Jump files={graph.files} select={go} />
        <button
          className="iconBtn"
          aria-label="Focus diagram"
          aria-pressed={wide}
          onClick={() => focus(!wide)}
        >
          <Icon name="Focus" />
        </button>
      </div>
      <main
        className={wide ? "wide" : hidden ? "hiddenLeft" : ""}
        style={{ "--rail": width + "px" } as React.CSSProperties}
      >
        <aside className="explorer">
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
              {showcase ? (
                <p>
                  Offline benchmark ·{" "}
                  <a href="https://github.com/Mouradd74/repoatlas/blob/main/docs/independent.json">
                    104 of 110 top-four hits
                  </a>
                </p>
              ) : (
                <Operations />
              )}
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
          <Coverage graph={graph} />
        </aside>
        <section className="stage">
          <Diagram
            key={diagram + JSON.stringify(nearby.files)}
            graph={nearby}
            active={active}
            select={select}
          />
          <div className="statusline">
            <span>{nearby.files.length} files in view</span>
            {diagram === "Map" && !filter && (
              <button aria-pressed={scope} onClick={() => scopeTo(!scope)}>
                Direct links only
              </button>
            )}
            <span>{graph.sha ? graph.sha.slice(0, 7) : "Sample project"}</span>
          </div>
        </section>
        <div className="rail">
          <div
            className="resize"
            role="separator"
            aria-label="Resize sidebar"
            aria-valuenow={width}
            aria-valuemin={310}
            aria-valuemax={520}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                size(
                  Math.min(
                    520,
                    Math.max(310, width + (e.key === "ArrowLeft" ? 20 : -20)),
                  ),
                );
              }
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                size(
                  Math.min(520, Math.max(310, window.innerWidth - e.clientX)),
                );
            }}
          />
          <CodeSearch {...session} active={active} select={go} />
          <aside className="inspector" key={active}>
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
              {direct} direct importers · {affected.length - direct} indirect
              only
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
        </div>
      </main>
    </>
  );
}

function Showcase() {
  const [index, choose] = useState(0);
  const graph = examples[index] as Graph;
  return (
    <>
      <header>
        <div className="brand">
          <Icon name="Logo" />
          RepoAtlas
        </div>
        <div className="bar showcaseBar">
          <span>Interactive demo</span>
          <div
            className="switch"
            aria-label="Repository snapshots"
            role="group"
          >
            {examples.map((g, i) => (
              <button
                key={g.sha}
                aria-pressed={i === index}
                onClick={() => choose(i)}
              >
                {i === 0 ? "Thesis · ML" : "RepoAtlas"}
              </button>
            ))}
          </div>
        </div>
        <a href="https://github.com/Mouradd74/repoatlas">GitHub ↗</a>
      </header>
      <Explorer key={graph.sha} graph={graph} id="" ai={false} />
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
        <div className="brand">
          <Icon name="Logo" />
          RepoAtlas
        </div>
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
        <a href="https://github.com/Mouradd74/repoatlas">GitHub ↗</a>
      </header>
      {error && <p role="alert">{error}</p>}
      <Explorer key={session.id} {...session} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  showcase ? <Showcase /> : <App />,
);
