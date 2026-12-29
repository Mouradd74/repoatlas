import { useState, useRef } from "react";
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
  const dirs = [...new Set(graph.files.map((f) => f.split("/")[0]))];
  const points = graph.files.map((file, i) => {
    const t = i * 2.4;
    const r = Math.sqrt((i + 0.6) / graph.files.length);
    const v = new Vector3(
      Math.cos(t) * 300 * r,
      Math.sin(t) * 208 * r,
      Math.sin(i * 4.1) * 110,
    ).applyAxisAngle(new Vector3(0, 1, 0), angle);
    const depth = 800 / (800 - v.z);
    return {
      file,
      x: 380 + v.x * depth * zoom,
      y: 265 + v.y * depth * zoom,
      color: colors[dirs.indexOf(file.split("/")[0]) % colors.length],
      depth,
    };
  });
  const find = (s: string) => points[graph.files.indexOf(s)];
  const neighbors = new Set(
    graph.edges.flatMap((e) =>
      e.from === active ? [e.to] : e.to === active ? [e.from] : [],
    ),
  );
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
              stroke={lit ? "#7cead1" : "#51647e"}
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
              <circle
                r={focus ? 22 : 15}
                fill={color}
                fillOpacity=".12"
                stroke={focus ? color : "none"}
              />
              <circle r={(focus ? 10 : 6) * depth} fill={color} />
              {(points.length <= 22 || focus || neighbors.has(file)) && (
                <text
                  textAnchor="middle"
                  y="35"
                  fill={focus ? "white" : "#d8e3ed"}
                >
                  {file.split("/").pop()}
                </text>
              )}
            </g>
          );
        })}
      </svg>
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
    </section>
  );
}
