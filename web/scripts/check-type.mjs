// Type rules: sizes and weights come from tokens.css only. Fails on raw font-size/font-weight/font in CSS outside
// tokens.css, and on arbitrary text sizes or heavy weights in components.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const rules = [
  { files: /\.css$/, skip: /tokens\.css$/, test: /font-(size|weight)\s*:\s*[^;]*\d|font\s*:\s*[^;]*\d+px/, why: "raw font size or weight in CSS; use a --text-* token" },
  { files: /\.(tsx|ts)$/, skip: /\.test\.tsx?$/, test: /text-\[[0-9.]+(px|rem)\]|font-(bold|extrabold|black)\b|font-\[[0-9]+\]/, why: "arbitrary text size or heavy weight; use a t-* class" },
];

const bad = [];
for (const file of walk("src")) {
  const text = readFileSync(file, "utf8").split("\n");
  for (const r of rules) {
    if (!r.files.test(file) || r.skip?.test(file)) continue;
    text.forEach((line, i) => r.test.test(line) && bad.push(`${file}:${i + 1}: ${r.why}`));
  }
}
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
