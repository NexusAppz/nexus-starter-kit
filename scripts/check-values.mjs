// commit の前に、値(ID・秘密・ホストなど)が入っていないかを検索する。Node.js だけで動く(依存なし)。
//
//   node scripts/check-values.mjs                 staged の足した行を検索する(既定)
//   node scripts/check-values.mjs --files <path>  指定したファイルの全部の行を検索する
//
// 当たった場所(ファイル・行・型の名前)だけを出し、当たった文字は出さない。
// 終了コード: 0 = 当たりなし、1 = 当たりあり、2 = 動かせない(git の失敗など)。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

// 公開してよいホスト。足すときは、PR で確かめる。
const ALLOWED_HOSTS = new Set(['json.schemastore.org']);
// 例に使う、予約されたドメイン(RFC 2606・RFC 6761)
const RESERVED_HOST = /(^|\.)(example\.(com|net|org)|[a-z0-9-]+\.(example|test|invalid|localhost))$|^localhost$/i;
// 作られたファイルで、検索しないもの(npm の lock は、公開の登録所の URL と hash だけ)
const SKIP_FILES = new Set(['package-lock.json']);

const PATTERNS = [
  { name: 'url', re: /https?:\/\/([^\s/'"`<>)\]]+)[^\s'"`<>)\]]*/g, keep: (m) => !isAllowedHost(m[1]) },
  { name: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { name: 'project_host', re: /[a-z0-9-]+\.(web\.app|firebaseapp\.com|firebaseio\.com|firebasestorage\.app|run\.app|appspot\.com|hosted\.app|cloudfunctions\.net|vercel\.app)\b/gi },
  { name: 'project_path', re: /\bprojects\/[a-z][a-z0-9-]{4,}/g },
  { name: 'service_account', re: /iam\.gserviceaccount\.com/gi },
  { name: 'nexus_id', re: /\b(cl|sub|rcp|tx|chk|anon|acc|req)_([A-Za-z0-9_-]{6,})/g, keep: (m) => !/^X+$/.test(m[2]) },
  { name: 'google_api_key', re: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: 'private_key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'jwt', re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { name: 'long_hex', re: /\b[0-9a-fA-F]{24,}\b/g },
  { name: 'long_random', re: /[A-Za-z0-9+/_-]{32,}={0,2}/g, keep: (m) => /[A-Z]/.test(m[0]) && /[a-z]/.test(m[0]) && /[0-9]/.test(m[0]) },
  { name: 'long_number', re: /\b\d{10,}\b/g },
];

function isAllowedHost(hostPort) {
  const host = hostPort.replace(/:\d+$/, '').toLowerCase();
  return ALLOWED_HOSTS.has(host) || RESERVED_HOST.test(host);
}

function isEnvFile(path) {
  return /^\.env(\..+)?$/.test(basename(path));
}

function scanLine(path, lineNo, text, hits) {
  if (isEnvFile(path) && /^\s*[A-Za-z0-9_]+\s*=\s*\S/.test(text)) {
    hits.push({ path, lineNo, name: 'env_value' });
  }
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      if (!p.keep || p.keep(m)) {
        hits.push({ path, lineNo, name: p.name });
        break; // 1 行に同じ型は 1 回だけ数える
      }
    }
  }
}

function scanStaged() {
  const diff = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'], // git のエラーの文も、そのまま画面に出さない
  });
  const hits = [];
  let path = null;
  let skip = false;
  let lineNo = 0;
  let files = 0;
  let lines = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      path = line === '+++ /dev/null' ? null : line.slice(6);
      skip = path === null || SKIP_FILES.has(basename(path));
      if (path !== null) {
        files++;
        if (isEnvFile(path) && basename(path) !== '.env.example') {
          hits.push({ path, lineNo: 0, name: 'env_file' }); // 値のファイル。中身は読まない
          skip = true;
        }
      }
      continue;
    }
    if (line.startsWith('@@')) {
      const m = /\+(\d+)/.exec(line);
      lineNo = m ? Number(m[1]) : 0;
      continue;
    }
    if (skip) continue;
    if (line.startsWith('+')) {
      lines++;
      scanLine(path, lineNo, line.slice(1).replace(/\r$/, ''), hits);
      lineNo++;
    }
  }
  return { hits, files, lines };
}

function scanFiles(paths) {
  const hits = [];
  let lines = 0;
  for (const path of paths) {
    if (SKIP_FILES.has(basename(path))) continue;
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    text.split('\n').forEach((line, i) => {
      lines++;
      scanLine(path, i + 1, line, hits);
    });
  }
  return { hits, files: paths.length, lines };
}

try {
  const args = process.argv.slice(2);
  const result = args[0] === '--files' ? scanFiles(args.slice(1)) : scanStaged();
  for (const h of result.hits) console.log(`${h.path}:${h.lineNo}: ${h.name}`);
  console.log(`checked files=${result.files} lines=${result.lines} hits=${result.hits.length}`);
  process.exitCode = result.hits.length === 0 ? 0 : 1;
} catch (e) {
  console.error(`check-values: failed (${e instanceof Error ? e.name : 'error'})`);
  process.exitCode = 2;
}
