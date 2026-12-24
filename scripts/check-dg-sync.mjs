// DEVELOPER_GUIDE.md のコードと、このリポジトリの 3 つのファイルが同じ文字かを比べる。Node.js だけで動く(依存なし)。
//
//   npm run check:dg -- <DEVELOPER_GUIDE.md のパス>
//
// 比べる組:
//   lib/nexus.ts                    付録 A の ts のコードブロック(A.1〜A.5)を、空行でつないだもの
//   public/nexus-checkout-return.js 付録 A の js のコードブロック
//   templates/checkout-12-5.js      12.5 の js のコードブロック
// 改行は LF にそろえて比べる。差のある組は、最初に違う行の番号だけを出す。
// DG の版は、付録 C の最後の行の日付だけを出す。
// 終了コード: 0 = すべて同じ、1 = 差あり、2 = 動かせない(パスなし・DG の形が違うなど)。
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);

function readText(pathOrUrl) {
  return readFileSync(pathOrUrl, 'utf8').replace(/\r\n/g, '\n');
}

// 見出し start から、次の見出し end の前までを切り出す
function section(text, start, end) {
  const s = text.indexOf(start);
  const e = s < 0 ? -1 : text.indexOf(end, s + start.length);
  if (s < 0 || e < 0) throw new Error(`section not found: ${start.trim()}`);
  return text.slice(s, e);
}

function codeBlocks(text, lang) {
  return [...text.matchAll(/\n```(\w+)\n([\s\S]*?)\n```\n/g)].filter((m) => m[1] === lang).map((m) => m[2]);
}

function extract(dg) {
  const appendixA = section(dg, '\n## 付録 A.', '\n## 付録 B.');
  const s125 = section(dg, '\n### 12.5 ', '\n## ');
  const ts = codeBlocks(appendixA, 'ts');
  const js = codeBlocks(appendixA, 'js');
  const tpl = codeBlocks(s125, 'js');
  if (ts.length === 0 || js.length === 0 || tpl.length !== 1) {
    throw new Error(`unexpected blocks: appendix A ts=${ts.length} js=${js.length}, 12.5 js=${tpl.length}`);
  }
  return [
    { file: 'lib/nexus.ts', from: `付録 A の ts(${ts.length} 個)`, code: ts.join('\n\n') + '\n' },
    { file: 'public/nexus-checkout-return.js', from: `付録 A の js(${js.length} 個)`, code: js.join('\n\n') + '\n' },
    { file: 'templates/checkout-12-5.js', from: '12.5 の js', code: tpl[0] + '\n' },
  ];
}

function lastRevisionDate(dg) {
  const appendixC = dg.slice(dg.indexOf('\n## 付録 C.'));
  const dates = [...appendixC.matchAll(/^\| (\d{4}-\d{2}-\d{2}) \|/gm)].map((m) => m[1]);
  return dates.length > 0 ? dates[dates.length - 1] : '(不明)';
}

function firstDiffLine(a, b) {
  const x = a.split('\n');
  const y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}

try {
  const dgPath = process.argv[2];
  if (!dgPath) {
    console.error('usage: npm run check:dg -- <DEVELOPER_GUIDE.md のパス>');
    process.exit(2);
  }
  const dg = readText(dgPath);
  console.log(`DG: 付録 C の最後の日付 ${lastRevisionDate(dg)}`);
  let diff = 0;
  for (const p of extract(dg)) {
    let mine;
    try {
      mine = readText(new URL(p.file, ROOT));
    } catch {
      console.log(`NG ${p.file}: ファイルが無い`);
      diff++;
      continue;
    }
    if (mine === p.code) {
      console.log(`OK ${p.file} = ${p.from}`);
    } else {
      console.log(`NG ${p.file}: ${p.from} と違う(最初に違う行 ${firstDiffLine(mine, p.code)})`);
      diff++;
    }
  }
  process.exitCode = diff === 0 ? 0 : 1;
} catch (e) {
  console.error(`check-dg-sync: failed (${e instanceof Error ? e.message : 'error'})`);
  process.exitCode = 2;
}
