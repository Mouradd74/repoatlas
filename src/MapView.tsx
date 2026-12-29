import { layout, folder, type Layout } from "./layout";
import { useState, useRef, useMemo, useEffect } from "react";
import { Vector3 } from "three";
import type { Graph } from "./graph";
const colors = ["#79efd0", "#98aaff", "#ffaf78", "#dd9dfb", "#76cdff"];
export function MapView({
  graph,
  active,
  select,
}: {
  graph: Graph;
  active: string;
  select: (s: string) => void;
}) {
  const [angle, rotate] = useState(0),
    [zoom, scale] = useState(1);
  const start = useRef<number | null>(null);
  const [mode, setMode] = useState<Layout>("Imports");
  const target = useMemo(() => layout(graph, mode), [graph, mode]);
  const [positions, move] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = target;
      move(target);
      return;
    }
    const begin = performance.now();
    let frame: number;
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - begin) / 450));
      current.current = from.map((v, i) =>
        v.clone().lerp(target[i], t * t * (3 - 2 * t)),
      );
      move(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  const dirs = [...new Set(graph.files.map(folder))];
  const cards = graph.files.length <= 7;
  const points = graph.files.map((file, i) => {
    const v = positions[i].clone().applyAxisAngle(new Vector3(0, 1, 0), angle);
    const depth = 800 / (800 - v.z);
    return {
      file,
      x: 380 + v.x * depth * zoom * (cards ? 0.74 : 1),
      y: 265 + v.y * depth * zoom,
      color: colors[dirs.indexOf(folder(file)) % colors.length],
      depth,
    };
  });
  const cardLayout =
    cards &&
    points.every((node, i) =>
      points
        .slice(i + 1)
        .every(
          (other) =>
            Math.abs(node.x - other.x) > 206 || Math.abs(node.y - other.y) > 72,
        ),
    ) &&
    points.every(
      (node) => node.x > 110 && node.x < 650 && node.y > 36 && node.y < 494,
    );
  const find = (s: string) => points[graph.files.indexOf(s)];
  const neighbors = new Set(
    graph.edges.flatMap((e) =>
      e.from === active ? [e.to] : e.to === active ? [e.from] : [],
    ),
  );
  // Place the selected label first. Reserve space around every node so a
  // lower-priority label never obscures a click target during rotation.
  const occupied = points.map((p) => ({
    x: p.x,
    y: p.y,
    width: 20,
    height: 19,
  }));
  const labels = new Map<string, number>();
  for (const point of [
    find(active),
    ...points.filter((p) => p.file !== active),
  ]) {
    const { file, x, y } = point;
    if (points.length > 22 && file !== active && !neighbors.has(file)) continue;
    const width = Math.min(22, file.split("/").pop()!.length) * 4.5 + 5;
    for (const offset of [36, -28]) {
      const center = y + offset - 5;
      if (
        occupied.some(
          (box) =>
            Math.abs(box.x - x) < box.width + width &&
            Math.abs(box.y - center) < box.height + 10,
        )
      )
        continue;
      labels.set(file, offset);
      occupied.push({ x, y: center, width, height: 10 });
      break;
    }
    if (file === active && !labels.has(file)) labels.set(file, 36);
  }
  return (
    <section className="canvas">
      <svg
        viewBox="0 0 760 530"
        aria-label="Dependency graph"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            start.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onLostPointerCapture={() => (start.current = null)}
        onPointerMove={(e) => {
          if (start.current !== null) {
            rotate(angle + (e.clientX - start.current) * 0.008);
            start.current = e.clientX;
          }
        }}
      >
        {graph.edges.map(({ from, to }) => {
          const a = find(from),
            b = find(to),
            lit = active === from || active === to;
          return (
            <line
              key={from + ">" + to}
              x1={a.x}
              x2={b.x}
              y1={a.y}
              y2={b.y}
              stroke={
                lit ? (active === from ? "#7cead1" : "#ffba81") : "#51647e"
              }
              strokeWidth={lit ? 2 : 1.2}
              opacity={lit ? 0.85 : 0.48}
            />
          );
        })}
        {points.map(({ file, x, y, color, depth }) => {
          const focus = file === active;
          return (
            <g
              key={file}
              transform={"translate(" + x + " " + y + ")"}
              onClick={() => select(file)}
              style={{ cursor: "pointer" }}
            >
              <title>{file}</title>
              {cardLayout ? (
                <g className="filecard">
                  <rect
                    x="-101"
                    width="202"
                    y="-33"
                    height="66"
                    rx="12"
                    fill={focus ? "#163330" : "#152031"}
                    stroke={focus ? "#77ebcd" : "#394d6a"}
                    strokeWidth={focus ? 2 : 1.4}
                  />
                  <circle
                    cx="-85"
                    cy="-12"
                    r="4"
                    fill={focus ? "#77ebcd" : "#9fafff"}
                  />
                  <text x="-77" y="-7" fill={focus ? "#8ce5ce" : "#a2b2cd"}>
                    {file.includes("/")
                      ? file.slice(0, file.lastIndexOf("/")).slice(-19)
                      : "root"}
                  </text>
                  <text x="-88" y="17" fill="#f1f4fc">
                    {file
                      .split("/")
                      .pop()!
                      .replace(/^(.{10}).{2,}(.{8})$/, "$1…$2")}
                  </text>
                </g>
              ) : (
                <>
                  <circle
                    r={focus ? 22 : 15}
                    fill={color}
                    fillOpacity=".12"
                    stroke={focus ? color : "none"}
                  />
                  <circle r={(focus ? 10 : 6) * depth} fill={color} />
                  {labels.has(file) && (
                    <text
                      textAnchor="middle"
                      y={labels.get(file)}
                      fill={focus ? "white" : "#d8e3ed"}
                    >
                      {file
                        .split("/")
                        .pop()!
                        .replace(/^(.{10}).{3,}(.{10})$/, "$1…$2")}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}
      </svg>
      <div className="switch layouts">
        {(["Imports", "Folders"] as const).map((option) => (
          <button
            key={option}
            aria-pressed={mode === option}
            onClick={() => {
              setMode(option);
              scale(1);
              rotate(0);
            }}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="controls">
        <button
          aria-label="Zoom out"
          onClick={() => scale(Math.max(0.5, zoom - 0.2))}
        >
          −
        </button>
        <button
          onClick={() => {
            rotate(0);
            scale(1);
          }}
        >
          Reset
        </button>
        <button
          aria-label="Zoom in"
          onClick={() => scale(Math.min(3, zoom + 0.2))}
        >
          +
        </button>
      </div>
      <small className="hint">Drag to rotate</small>
      <div className="legend">
        <span>Imports</span>
        <span>Imported by</span>
      </div>
    </section>
  );
}
