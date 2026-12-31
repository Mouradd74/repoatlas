/** Parse Git's NUL-delimited name list without splitting paths on whitespace. */
export function readChangedFiles(output: string): string[] {
  if (!output) return [];
  if (!output.endsWith("\0")) {
    throw new Error(
      "Expected a NUL-delimited file list from git diff --name-only -z.",
    );
  }
  return output.slice(0, -1).split("\0");
}
