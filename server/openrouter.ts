export async function provider<T>(
  route: "chat/completions" | "embeddings",
  payload: object,
): Promise<T> {
  const key = process.env.OPENROUTER_KEY;
  if (!key) throw Error("Missing key");
  const response = await fetch("https://openrouter.ai/api/v1/" + route, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(25000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw Error("Provider unavailable");
  return (await response.json()) as T;
}
export async function chat(instructions: string, data: object, json = false) {
  const result = await provider<{
    choices: { message: { content: string } }[];
  }>("chat/completions", {
    model: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini",
    max_tokens: 500,
    ...(json ? { response_format: { type: "json_object" } } : {}),
    messages: [
      { role: "system", content: instructions },
      { role: "user", content: JSON.stringify(data) },
    ],
  });
  const content = result.choices[0].message.content;
  if (typeof content !== "string" || !content.trim())
    throw Error("Invalid response");
  return content;
}
