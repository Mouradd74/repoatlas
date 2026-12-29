import type { Graph } from "./graph";
import { hierarchy } from "./hierarchy";
import { permalink } from "./evidence";
type Props = { graph: Graph; active: string; select: (file: string) => void };

export function Hierarchy({ graph, active, select }: Props) {
  const levels = hierarchy(graph);
  const nodes = new Map<string, { x: number; y: number }>();
  let y = 20;
  const headings = levels.map((level, i) => {
    const top = y;
    y += 34;
    level.forEach((file, j) => {
      const count = Math.min(4, level.length - 4 * Math.floor(j / 4));
      const x = 360 + ((j % 4) - (count - 1) / 2) * 174;
      nodes.set(file, { x, y: y + Math.floor(j / 4) * 62 });
    });
    y += Math.ceil(level.length / 4) * 62 + 52;
    return (
      <text key={i} x="18" y={top + 6}>
        {i === 0 ? "ROOTS" : "LEVEL " + i}
      </text>
    );
  });
  const lines = graph.edges
    .map((edge) => ({
      ...edge,
      lit: edge.from === active || edge.to === active,
    }))
    .sort((a, b) => Number(a.lit) - Number(b.lit));
  return (
    <section className="architecture">
      <p>
        Imports flow down. Select a file to trace its connections. Cycles share
        a level.
      </p>
      <svg viewBox={"0 0 720 " + y} aria-label="Dependency hierarchy">
        <defs>
          <marker
            id="tip"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M0 0L10 5L0 10Z" fill="#9cc8da" />
          </marker>
        </defs>
        {headings}
        {lines.map(({ from, to, lit }) => {
          const a = nodes.get(from)!,
            b = nodes.get(to)!;
          const mid = (a.y + b.y + 44) / 2;
          return (
            <path
              key={JSON.stringify([from, to])}
              d={
                a.y === b.y
                  ? "M" +
                    a.x +
                    " " +
                    a.y +
                    " Q" +
                    (a.x + b.x) / 2 +
                    " " +
                    (a.y - 45) +
                    " " +
                    b.x +
                    " " +
                    b.y
                  : "M" +
                    a.x +
                    " " +
                    (a.y + 44) +
                    " C" +
                    a.x +
                    " " +
                    mid +
                    " " +
                    b.x +
                    " " +
                    mid +
                    " " +
                    b.x +
                    " " +
                    b.y
              }
              stroke={
                lit ? (from === active ? "#79efd0" : "#ffba81") : "#59718e"
              }
              strokeWidth={lit ? 2.4 : 1.25}
              opacity={lit ? 1 : 0.36}
              fill="none"
              markerEnd="url(#tip)"
            />
          );
        })}
        {[...nodes].map(([file, { x, y }]) => (
          <foreignObject key={file} x={x - 80} y={y} width="160" height="44">
            <button
              title={file}
              aria-label={file}
              aria-pressed={file === active}
              onClick={() => select(file)}
            >
              <small>
                {file.slice(0, file.lastIndexOf("/") + 1) || "root"}
              </small>
              {file.split("/").pop()}
            </button>
          </foreignObject>
        ))}
      </svg>
    </section>
  );
}

export function Infrastructure({ graph, active, select }: Props) {
  const resources = graph.resources ?? [];
  return (
    <section className="architecture infra">
      <h3>Infrastructure references</h3>
      <p>
        Detected in source · Select a file or open a line to verify. Deployment
        and live traffic are unknown.
      </p>
      {!resources.length && (
        <p>
          No supported routes, HTTP hosts or database clients found in this
          scan.
        </p>
      )}
      {graph.files.map((file) => {
        const links = resources.filter(
          (r, i) =>
            r.file === file &&
            resources.findIndex(
              (x) =>
                x.file === file && x.kind === r.kind && x.label === r.label,
            ) === i,
        );
        if (!links.length) return null;
        return (
          <div className="services" key={file}>
            <button aria-pressed={file === active} onClick={() => select(file)}>
              {file}
            </button>
            <div>
              {links.map((r) => (
                <div className="service" key={r.kind + r.line + r.label}>
                  <small>
                    {r.kind === "Route"
                      ? "Handles"
                      : r.kind === "HTTP"
                        ? "Calls"
                        : r.kind === "Host"
                          ? "References host"
                          : r.kind === "ML"
                            ? "ML library"
                            : "Imports client"}
                  </small>
                  <strong>{r.label}</strong>
                  {graph.sha && (
                    <a
                      href={permalink(graph, {
                        path: file,
                        start: r.line,
                        end: r.line,
                        text: "",
                      })}
                      target="_blank"
                      rel="noreferrer"
                    >
                      L{r.line} ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
