// サーバーを持たない流れの例(/no-server)のために、templates/checkout-12-5.js(開発者ガイド 12.5 と同じ文字)の
// 伏せ字を環境変数で埋めて、public/no-server/checkout.js を作る。Node.js だけで動く(依存なし)。
// npm run build の前(prebuild)に動く。作ったファイルは公開されるため、公開してよい値だけを使う。
// 作ったファイルはリポジトリに入れない(.gitignore)。
//
// 終了コード: 0 = 作った、または設定が無いので作らなかった、1 = 設定の形が違う。
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const TEMPLATE = new URL('templates/checkout-12-5.js', ROOT);
const OUT_DIR = new URL('public/no-server/', ROOT);
const OUT = new URL('checkout.js', OUT_DIR);

// 伏せ字(引用符を含めて)と、埋める環境変数の名前
export const PLACEHOLDERS = [
  { text: "'<NEXUSの基底URL>'", env: 'NEXUS_BASE_URL' },
  { text: "'<CHECKOUT_ID>'", env: 'NEXUS_CHECKOUT_ID' },
  { text: "'<RETURN_URI>'", env: 'NO_SERVER_CHECKOUT_RETURN_URI' },
];

// 形を確かめる。問題のある環境変数の名前を返す(値は返さない)
export function problemsOf(env) {
  const problems = [];
  if (!isHttpsBase(env.NEXUS_BASE_URL)) problems.push('NEXUS_BASE_URL');
  if (!/^[A-Za-z0-9_-]+$/.test(env.NEXUS_CHECKOUT_ID ?? '')) problems.push('NEXUS_CHECKOUT_ID');
  if (!isReturnUri(env.NO_SERVER_CHECKOUT_RETURN_URI)) problems.push('NO_SERVER_CHECKOUT_RETURN_URI');
  return problems;
}

// 伏せ字を、JSON の文字列(JavaScript の文字列として安全な形)で置き換える。伏せ字は 1 回ずつ現れる前提
export function fillTemplate(source, env) {
  let out = source;
  for (const p of PLACEHOLDERS) {
    const count = out.split(p.text).length - 1;
    if (count !== 1) throw new Error(`placeholder count is ${count}: ${p.env}`);
    out = out.replace(p.text, () => JSON.stringify(env[p.env]));
  }
  return out;
}

function isHttpsBase(value) {
  if (!value || value.endsWith('/')) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.search === '' && u.hash === '' && value === `${u.origin}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return false;
  }
}

function isReturnUri(value) {
  if (!value || value.includes('?') || value.includes('#')) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function main() {
  const env = process.env;
  rmSync(OUT, { force: true }); // 前のビルドの値を残さない
  if (!env.NO_SERVER_CHECKOUT_RETURN_URI) {
    console.log('build-no-server: NO_SERVER_CHECKOUT_RETURN_URI が無いため、作らない(/no-server は「未設定」と出す)');
    return 0;
  }
  const problems = problemsOf(env);
  if (problems.length > 0) {
    console.error(`build-no-server: 形の違う環境変数: ${problems.join(', ')}`);
    return 1;
  }
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT, fillTemplate(readFileSync(TEMPLATE, 'utf8'), env));
  console.log('build-no-server: public/no-server/checkout.js を作った');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
