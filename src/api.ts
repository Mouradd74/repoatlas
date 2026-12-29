async function read(response: Response) {
  const data = await response.json();
  if (!response.ok) {
    const retry = Number(response.headers.get("retry-after"));
    const message =
      data.error ||
      (typeof data.detail === "string"
        ? data.detail
        : "Could not process the request.");
    throw Error(
      message + (retry ? " Try again in " + retry + " seconds." : ""),
    );
  }
  return data;
}
export async function post<T>(
  route: string,
  body: unknown,
  progress?: (state: string) => void,
): Promise<T> {
  const signal = AbortSignal.timeout(300000);
  let data = await read(
    await fetch("/api/" + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }),
  );
  while (route === "map" && ["queued", "running"].includes(data.state)) {
    progress?.(data.state === "queued" ? "Queued…" : "Indexing…");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    data = await read(
      await fetch("/api/jobs/" + encodeURIComponent(data.id), { signal }),
    );
  }
  return data as T;
}
