import { useState } from "react";
import type { Graph, InventoryItem } from "./graph";

type Props = {
  graph: Graph;
  active: string;
  select: (file: string) => void;
  filter: string;
};
export function Coverage({ graph }: { graph: Graph }) {
  const rows = graph.inventory;
  if (!rows) return null;
  const groups = new Map<string, number>();
  for (const row of rows) {
    const label = row.status === "indexed" ? row.kind : row.status;
    groups.set(label, (groups.get(label) ?? 0) + 1);
  }
  const skipped = rows.filter((row) => row.status !== "indexed");
  return (
    <details className="coverage">
      <summary>
        Scan coverage · {graph.files.length} indexed / {rows.length} discovered
        · {graph.sha.slice(0, 7)}
      </summary>
      <div>
        {[...groups].map(([label, n]) => (
          <span key={label}>
            {label} <b>{n}</b>
          </span>
        ))}
      </div>
      <p>
        Model artifacts and other metadata are listed by name only. Text-only
        files are searchable without structural analysis.
      </p>
      <ul>
        {skipped.map((row) => (
          <li key={row.path}>
            {row.path} <span>{row.status}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Folder({
  prefix,
  rows,
  active,
  filter,
  select,
  graph,
}: Props & { prefix: string; rows: InventoryItem[] }) {
  const folders = new Map<string, InventoryItem[]>();
  const files: InventoryItem[] = [];
  for (const item of rows) {
    const relative = item.path.slice(prefix.length);
    const end = relative.indexOf("/");
    if (end < 0) files.push(item);
    else {
      const name = relative.slice(0, end);
      if (!folders.has(name)) folders.set(name, []);
      folders.get(name)!.push(item);
    }
  }
  const [expanded, toggle] = useState<boolean | undefined>();
  const children = (
    <>
      {[...folders].map(([name, group]) => (
        <Folder
          key={name}
          prefix={prefix + name + "/"}
          rows={group}
          {...{ active, filter, select, graph }}
        />
      ))}
      {files.map(({ path, status, kind }) =>
        status === "indexed" || status === "text only" ? (
          <button
            key={path}
            title={path}
            aria-label={path}
            aria-pressed={active === path}
            onClick={() => select(path)}
          >
            {path.slice(prefix.length)}
          </button>
        ) : (
          <span className="unindexed" title={path + " · " + status} key={path}>
            {path.slice(prefix.length)}{" "}
            <small>{kind === "Model artifact" ? "model" : status}</small>
          </span>
        ),
      )}
    </>
  );
  if (!prefix) return children;
  const open = expanded ?? (!!filter || active.startsWith(prefix));
  return (
    <details
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) toggle(e.currentTarget.open);
      }}
    >
      <summary>
        {prefix.split("/").at(-2)} <small>{rows.length}</small>
      </summary>
      {open && children}
    </details>
  );
}

export function FileTree(props: Props) {
  const q = props.filter.toLowerCase().trim();
  const rows = props.graph.inventory!.filter((item) =>
    item.path.toLowerCase().includes(q),
  );
  return (
    <nav className="tree">
      {!rows.length && <p>No matching paths.</p>}
      <Folder key={q} prefix="" rows={rows.slice(0, 1500)} {...props} />
      {rows.length > 1500 && <p>Filter to see more paths.</p>}
    </nav>
  );
}
