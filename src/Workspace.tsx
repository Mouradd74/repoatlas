import { useLayoutEffect, useRef, useState } from "react";

const paths = {
  Map: "M6 6L17 10M6 6L8 18M17 10L8 18 M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  Hierarchy: "M9 3h6v5H9zM12 8v4M5 16v-4h14v4M2 16h6v5H2zM16 16h6v5h-6z",
  Infrastructure: "M3 3h18v7H3zM3 14h18v7H3zM6 6h2M6 17h2",
  Panel: "M3 4h18v16H3zM9 4v16",
  Focus: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  Spark: "M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4ZM19 2v6M16 5h6",
  Logo: "M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5",
  Search: "M17 17l5 5M2 10a8 8 0 1 0 16 0a8 8 0 1 0-16 0",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="glyph"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Jump({
  files,
  select,
}: {
  files: string[];
  select: (file: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, set] = useState("");
  const matches = files
    .filter((file) => file.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 12);
  function open() {
    set("");
    ref.current?.showModal();
    ref.current?.querySelector("input")?.focus();
  }
  useLayoutEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  function choose(file: string) {
    select(file);
    ref.current?.close();
  }
  return (
    <>
      <button className="jump" onClick={open}>
        <Icon name="Search" />
        Go to file <kbd>⌘ K</kbd>
      </button>
      <dialog aria-label="Go to file" ref={ref}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (matches.length) choose(matches[0]);
          }}
        >
          <input
            value={query}
            placeholder="Find a file…"
            aria-label="Find a file"
            onChange={(e) => set(e.target.value)}
          />
          <button type="button" onClick={() => ref.current?.close()}>
            Esc
          </button>
        </form>
        {!matches.length && <p>No indexed file matches.</p>}
        {matches.map((file) => (
          <button className="result" key={file} onClick={() => choose(file)}>
            {file}
          </button>
        ))}
      </dialog>
    </>
  );
}
