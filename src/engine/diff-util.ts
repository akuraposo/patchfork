/**
 * Generates a standard `git apply`-compatible unified diff between two text strings
 * using an exact line-level LCS algorithm.
 */
export function createUnifiedFileDiff(
  filePath: string,
  oldText: string | null,
  newText: string | null
): string {
  const normPath = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (oldText === newText) return "";

  const oldLines = oldText === null ? [] : splitLines(oldText);
  const newLines = newText === null ? [] : splitLines(newText);

  const header: string[] = [`diff --git a/${normPath} b/${normPath}`];
  if (oldText === null) {
    header.push("new file mode 100644");
    header.push("--- /dev/null");
    header.push(`+++ b/${normPath}`);
    header.push(`@@ -0,0 +1,${newLines.length} @@`);
    for (const line of newLines) header.push(`+${line}`);
    return `${header.join("\n")}\n`;
  }
  if (newText === null) {
    header.push("deleted file mode 100644");
    header.push(`--- a/${normPath}`);
    header.push("+++ /dev/null");
    header.push(`@@ -1,${oldLines.length} +0,0 @@`);
    for (const line of oldLines) header.push(`-${line}`);
    return `${header.join("\n")}\n`;
  }

  header.push(`--- a/${normPath}`);
  header.push(`+++ b/${normPath}`);

  const ops = computeLineDiffOps(oldLines, newLines);
  const hunks = buildHunks(ops, 3);
  if (hunks.length === 0) return "";
  return `${header.join("\n")}\n${hunks.join("\n")}\n`;
}

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

type DiffOp =
  | { kind: "eq"; line: string; oldIdx: number; newIdx: number }
  | { kind: "del"; line: string; oldIdx: number }
  | { kind: "add"; line: string; newIdx: number };

function computeLineDiffOps(a: string[], b: string[]): DiffOp[] {
  // Trim common prefix and suffix first so large files with localized edits avoid O(M*N) DP allocation
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  const ops: DiffOp[] = [];

  for (let p = 0; p < prefix; p++) {
    ops.push({ kind: "eq", line: a[p], oldIdx: p, newIdx: p });
  }

  const m = midA.length;
  const n = midB.length;
  if (m * n > 2_000_000) {
    for (let i = 0; i < m; i++) {
      ops.push({ kind: "del", line: midA[i], oldIdx: prefix + i });
    }
    for (let j = 0; j < n; j++) {
      ops.push({ kind: "add", line: midB[j], newIdx: prefix + j });
    }
  } else {
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ kind: "eq", line: midA[i], oldIdx: prefix + i, newIdx: prefix + j });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ kind: "del", line: midA[i], oldIdx: prefix + i });
        i++;
      } else {
        ops.push({ kind: "add", line: midB[j], newIdx: prefix + j });
        j++;
      }
    }
    while (i < m) {
      ops.push({ kind: "del", line: midA[i], oldIdx: prefix + i });
      i++;
    }
    while (j < n) {
      ops.push({ kind: "add", line: midB[j], newIdx: prefix + j });
      j++;
    }
  }

  for (let s = 0; s < suffix; s++) {
    const oldIdx = a.length - suffix + s;
    const newIdx = b.length - suffix + s;
    ops.push({ kind: "eq", line: a[oldIdx], oldIdx, newIdx });
  }

  return ops;
}

function buildHunks(ops: DiffOp[], context: number): string[] {
  const changeIndices: number[] = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].kind !== "eq") changeIndices.push(i);
  }
  if (changeIndices.length === 0) return [];

  const ranges: Array<[number, number]> = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - context);
    const end = Math.min(ops.length - 1, idx + context);
    if (ranges.length === 0 || start > ranges[ranges.length - 1][1] + 1) {
      ranges.push([start, end]);
    } else {
      ranges[ranges.length - 1][1] = end;
    }
  }

  const hunks: string[] = [];
  for (const [start, end] of ranges) {
    let oldStart = 1;
    let newStart = 1;
    for (let k = 0; k < start; k++) {
      const op = ops[k];
      if (op.kind === "eq" || op.kind === "del") oldStart++;
      if (op.kind === "eq" || op.kind === "add") newStart++;
    }

    let oldCount = 0;
    let newCount = 0;
    const body: string[] = [];
    for (let k = start; k <= end; k++) {
      const op = ops[k];
      if (op.kind === "eq") {
        oldCount++;
        newCount++;
        body.push(` ${op.line}`);
      } else if (op.kind === "del") {
        oldCount++;
        body.push(`-${op.line}`);
      } else {
        newCount++;
        body.push(`+${op.line}`);
      }
    }

    hunks.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    hunks.push(...body);
  }

  return hunks;
}
