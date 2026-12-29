import express from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { load, repository } from "./github";
import { answer } from "./assistant";
import type { Graph } from "../src/graph";

const app = express();
const graphs = new Map<string, Graph>();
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
    const graph = await load(repository(req.body.repo));
    const id = randomUUID();
    if (graphs.size >= 10) graphs.delete(graphs.keys().next().value!);
    graphs.set(id, graph);
    res.json({ graph, id, ai: Boolean(process.env.OPENROUTER_KEY) });
  } catch {
    res.status(400).json({
      error:
        "Check the public GitHub URL and JS/TS files. GitHub may also be rate-limited or unavailable.",
    });
  }
});
app.post("/api/ask", async (req, res) => {
  const graph = graphs.get(req.body?.id);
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
