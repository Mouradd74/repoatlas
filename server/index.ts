import express from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { load, repository } from "./github";
import { answer, explain } from "./assistant";
import { shortlist } from "./search";

const app = express();
const graphs = new Map<string, Awaited<ReturnType<typeof load>>>();
app.disable("x-powered-by");
app.use(
  "/api",
  rateLimit({ windowMs: 60000, limit: 10 }),
  express.json({ limit: "8kb" }),
  (req, res, next) => {
    if (
      !req.is("application/json") ||
      req.headers.host !== "127.0.0.1:4173" ||
      (req.headers.origin && req.headers.origin !== "http://127.0.0.1:4173")
    )
      return res.sendStatus(403);
    next();
  },
);
app.post("/api/map", async (req, res) => {
  try {
    const snapshot = await load(repository(req.body.repo));
    const { graph } = snapshot;
    const id = randomUUID();
    if (graphs.size >= 10) graphs.delete(graphs.keys().next().value!);
    graphs.set(id, snapshot);
    res.json({ graph, id, ai: Boolean(process.env.OPENROUTER_KEY) });
  } catch {
    res.status(400).json({
      error:
        "Check the public GitHub URL and JS/TS files. GitHub may also be rate-limited or unavailable.",
    });
  }
});
app.post("/api/search", async (req, res) => {
  const snapshot = graphs.get(req.body?.id);
  const { question, file, previous } = req.body ?? {};
  if (
    !snapshot ||
    !snapshot.graph.files.includes(file) ||
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 500
  )
    return res
      .status(400)
      .json({ error: "Reload the repository and enter a question." });
  const prior = typeof previous === "string" ? previous.slice(0, 750) : "";
  const matches = shortlist(
    snapshot.parts,
    question +
      (/\b(it|that|this|they|those)\b/i.test(question) ? " " + prior : ""),
    file,
  );
  if (req.body.explain !== true || !matches.length)
    return res.json({ matches });
  try {
    return res.json(
      await explain(matches, question, {
        graph: snapshot.graph,
        file,
        previous: prior,
      }),
    );
  } catch {
    return res.status(502).json({
      error:
        "Could not get a cited answer. Check your OpenRouter settings or try another question.",
    });
  }
});
app.post("/api/ask", async (req, res) => {
  const graph = graphs.get(req.body?.id)?.graph;
  const question = req.body?.question;
  if (
    !graph ||
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 500
  )
    return res
      .status(400)
      .json({ error: "Reload the graph and ask a short question." });
  try {
    res.json({ answer: await answer(graph, question) });
  } catch {
    res.status(502).json({
      error: "OpenRouter unavailable. Check the key, model and account limits.",
    });
  }
});
app.use(express.static("dist"));
app.listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
