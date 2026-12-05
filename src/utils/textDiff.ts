// So sánh 2 đoạn chữ theo từng từ (LCS) để tô chỗ khác trong bảng đồng bộ từ file — câu dài chỉ lệch 1–2 từ
// thì nhìn bằng mắt không ra. Tách theo khoảng trắng, dấu câu dính theo từ.

export type DiffPart = { text: string; type: "same" | "removed" | "added" };

// Câu quá dài thì bỏ qua (bảng LCS = n × m ô)
const MAX_CELLS = 250_000;

const tokenize = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Trả về 2 dãy để hiển thị: `before` (từ bị bỏ đánh `removed`) và `after` (từ thêm vào đánh `added`).
 * `null` khi câu quá dài để so.
 */
export function diffWords(a: string, b: string): { before: DiffPart[]; after: DiffPart[] } | null {
  const x = tokenize(a);
  const y = tokenize(b);
  if ((x.length + 1) * (y.length + 1) > MAX_CELLS) return null;

  // lcs[i][j] = độ dài chuỗi con chung dài nhất của x[i..] và y[j..]
  const lcs: number[][] = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const before: DiffPart[] = [];
  const after: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      before.push({ text: x[i], type: "same" });
      after.push({ text: y[j], type: "same" });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      before.push({ text: x[i++], type: "removed" });
    } else {
      after.push({ text: y[j++], type: "added" });
    }
  }
  while (i < x.length) before.push({ text: x[i++], type: "removed" });
  while (j < y.length) after.push({ text: y[j++], type: "added" });
  return { before, after };
}
