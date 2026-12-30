import { load, repository } from "./github";

// Only the trusted scanner runs. No repository code or shell commands.
const graph = await load(
  repository(process.argv[2]),
  undefined,
  process.argv[3],
);
process.stdout.write(JSON.stringify(graph));
