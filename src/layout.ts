import { Vector3 } from "three";
import type { Graph } from "./graph";

export const folder = (file: string) =>
  file.includes("/") ? file.split("/")[0] : ".";
export type Layout = "Imports" | "Folders";

// Fixed seeds and cooling schedule keep a snapshot stable across selections.
export function layout({ files, edges }: Graph, mode: Layout) {
  const folders = [...new Set(files.map(folder))];
  const anchors = files.map((file) => {
    const angle =
      (2 * Math.PI * folders.indexOf(folder(file))) / folders.length;
    return folders.length === 1
      ? new Vector3()
      : new Vector3(220 * Math.cos(angle), 155 * Math.sin(angle), 0);
  });
  const points = files.map(
    (_, i) => new Vector3(160 * Math.cos(2.4 * i), 130 * Math.sin(2.4 * i), 0),
  );
  const index = new Map(files.map((file, i) => [file, i]));
  const links = edges.map((e) => [index.get(e.from)!, index.get(e.to)!]);
  const delta = new Vector3();
  const forces = points.map(() => new Vector3());
  for (let step = 0; step < 140; step++) {
    for (const [i, p] of points.entries()) {
      const force = forces[i].copy(p).multiplyScalar(-0.04);
      if (mode === "Folders")
        force.addScaledVector(delta.subVectors(anchors[i], p), 0.26);
      for (let j = 0; j < i; j++) {
        delta.subVectors(p, points[j]);
        const strength = 1300 / Math.max(delta.lengthSq(), 1);
        force.addScaledVector(delta, strength);
        forces[j].addScaledVector(delta, -strength);
      }
    }
    for (const [i, j] of links) {
      delta.subVectors(points[j], points[i]);
      const strength = mode === "Folders" ? 0.02 : 0.105;
      forces[i].addScaledVector(delta, strength);
      forces[j].addScaledVector(delta, -strength);
    }
    points.forEach((p, i) =>
      p.add(forces[i].clampLength(0, 12 * (1 - step / 140))),
    );
  }
  // Fit the default projection with space for labels and controls.
  for (const axis of ["x", "y"] as const) {
    const values = points.map((p) => p[axis]);
    const min = Math.min(...values),
      max = Math.max(...values);
    const scale = (axis === "x" ? 560 : 320) / Math.max(max - min, 180);
    for (const p of points) p[axis] = (p[axis] - (min + max) / 2) * scale;
  }
  return points.map((p, i) => {
    p.z = 80 * Math.sin(4.1 * i);
    return p;
  });
}
