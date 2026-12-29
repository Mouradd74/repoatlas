export async function post<T>(route: string, body: unknown): Promise<T> {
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
