// scripts/build-no-server.mjs(12.5 の伏せ字を埋める)の単体テスト。ファイルは書かない。値はすべて形だけの作り物。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const { PLACEHOLDERS, fillTemplate, problemsOf } = await import(new URL('../scripts/build-no-server.mjs', import.meta.url));
const template = readFileSync(new URL('../templates/checkout-12-5.js', import.meta.url), 'utf8');
const ENV = {
  NEXUS_BASE_URL: 'https://nexus.example.test',
  NEXUS_CHECKOUT_ID: 'chk_XXXXXXXX',
  NO_SERVER_CHECKOUT_RETURN_URI: 'https://app.example.test/no-server',
};

test('伏せ字は、テンプレートに 1 回ずつある', () => {
  for (const p of PLACEHOLDERS) assert.equal(template.split(p.text).length - 1, 1, p.env);
});
test('埋めた後は伏せ字が残らず、3 つの定数が環境変数の値になる', () => {
  const out = fillTemplate(template, ENV);
  for (const p of PLACEHOLDERS) assert.equal(out.includes(p.text), false);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(out + '\nthis.values = [NEXUS_BASE, CHECKOUT_ID, RETURN_URI];', ctx);
  assert.deepEqual([...ctx.values], [ENV.NEXUS_BASE_URL, ENV.NEXUS_CHECKOUT_ID, ENV.NO_SERVER_CHECKOUT_RETURN_URI]);
});
test('埋めた後の startCheckout は、query の 4 つで確認画面へ移る', () => {
  const out = fillTemplate(template, ENV);
  const store = new Map();
  const ctx = {
    URLSearchParams,
    JSON,
    btoa,
    String,
    Uint8Array,
    crypto: globalThis.crypto,
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    location: { assign: (url) => { ctx.assigned = url; } },
  };
  vm.createContext(ctx);
  vm.runInContext(out + '\nthis.startCheckout = startCheckout;', ctx);
  ctx.startCheckout('product-c');
  const u = new URL(ctx.assigned);
  assert.equal(u.origin + u.pathname, `${ENV.NEXUS_BASE_URL}/oauth/sandbox/checkout`);
  assert.deepEqual([...u.searchParams.keys()], ['checkout_id', 'product_id', 'return_uri', 'state']);
  assert.equal(u.searchParams.get('return_uri'), ENV.NO_SERVER_CHECKOUT_RETURN_URI);
  assert.match(u.searchParams.get('state'), /^[A-Za-z0-9_-]{43}$/);
});
test('値の中の引用符は、文字列の外に出ない', () => {
  const out = fillTemplate(template, { ...ENV, NEXUS_CHECKOUT_ID: "x'; alert(1); '" });
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(out + '\nthis.id = CHECKOUT_ID;', ctx);
  assert.equal(ctx.id, "x'; alert(1); '");
});
test('形の確かめ: 問題のある名前だけを返す', () => {
  assert.deepEqual(problemsOf(ENV), []);
  assert.deepEqual(problemsOf({}), ['NEXUS_BASE_URL', 'NEXUS_CHECKOUT_ID', 'NO_SERVER_CHECKOUT_RETURN_URI']);
  assert.deepEqual(problemsOf({ ...ENV, NEXUS_BASE_URL: 'https://nexus.example.test/' }), ['NEXUS_BASE_URL']);
  assert.deepEqual(problemsOf({ ...ENV, NEXUS_CHECKOUT_ID: "x'y" }), ['NEXUS_CHECKOUT_ID']);
  assert.deepEqual(problemsOf({ ...ENV, NO_SERVER_CHECKOUT_RETURN_URI: 'https://app.example.test/no-server#x' }), ['NO_SERVER_CHECKOUT_RETURN_URI']);
});
test('伏せ字が 1 回でなければ、止める', () => {
  assert.throws(() => fillTemplate(template + "\n'<CHECKOUT_ID>'", ENV), /placeholder count is 2/);
});
