export type TermsChange = { kind: "added" | "removed"; text: string };

function lines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * What differs between two versions of the terms, line by line and in reading
 * order. A changed line shows as the old one removed and the new one added.
 */
export function termsChanges(before: string, after: string): TermsChange[] {
  const a = lines(before);
  const b = lines(after);
  // Longest common subsequence, from the end.
  const common = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i][j] =
        a[i] === b[j]
          ? common[i + 1][j + 1] + 1
          : Math.max(common[i + 1][j], common[i][j + 1]);
  const changes: TermsChange[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (
      i < a.length &&
      (j === b.length || common[i + 1][j] >= common[i][j + 1])
    )
      changes.push({ kind: "removed", text: a[i++] });
    else changes.push({ kind: "added", text: b[j++] });
  }
  return changes;
}
