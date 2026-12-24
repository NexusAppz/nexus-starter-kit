// lib/app.ts(アプリのつなぎ)の単体テスト。ネットワークを使わない。値はすべて形だけの作り物。
import { test } from 'node:test';
import assert from 'node:assert/strict';

const app = await import(new URL('../lib/app.ts', import.meta.url));

const ENV = {
  SAMPLE_PRODUCT_TA_ID: 'product-ta',
  SAMPLE_PRODUCT_TA_PRICE: '10',
  SAMPLE_PRODUCT_TB_ID: 'product-tb',
  SAMPLE_PRODUCT_TB_PRICE: '30',
};

test('商品: 2 つとも正の整数の価格があれば読む', () => {
  assert.deepEqual(app.readSpendProducts(ENV), {
    ta: { key: 'ta', id: 'product-ta', price: 10 },
    tb: { key: 'tb', id: 'product-tb', price: 30 },
  });
});
test('商品: 足りない・価格の形の誤り・同じ ID は null', () => {
  assert.equal(app.readSpendProducts({ ...ENV, SAMPLE_PRODUCT_TB_ID: undefined }), null);
  for (const price of ['0', '-1', '1.5', '01', 'x', '', '9'.repeat(20)]) {
    assert.equal(app.readSpendProducts({ ...ENV, SAMPLE_PRODUCT_TA_PRICE: price }), null, price);
  }
  assert.equal(app.readSpendProducts({ ...ENV, SAMPLE_PRODUCT_TB_ID: 'product-ta' }), null);
});
test('商品: ID から ta・tb を引く', () => {
  const p = app.readSpendProducts(ENV);
  assert.equal(app.productKeyOf(p, 'product-ta'), 'ta');
  assert.equal(app.productKeyOf(p, 'product-tb'), 'tb');
  assert.equal(app.productKeyOf(p, 'other'), null);
});

test('価格: 画面に出す値と expectedAmount は、同じ SAMPLE_PRODUCT_*_PRICE から来る(付録 A.0)', async () => {
  const { readFile } = await import('node:fs/promises');
  const p = app.readSpendProducts(ENV);
  const shown = app.spendPrices(p);
  assert.deepEqual(shown, { ta: 10, tb: 30 });
  for (const key of ['ta', 'tb']) {
    const intent = app.spendIntent(p[key], 'key-0000');
    assert.equal(intent.expectedAmount, shown[key], key);
    assert.equal(intent.productId, p[key].id, key);
    assert.equal(app.pendingSpendData(intent).expectedAmount, String(shown[key]), key);
  }
  // 画面(ページ)は spendPrices を、準備の要求は spendIntent を使う
  const page = await readFile(new URL('../app/spend/page.tsx', import.meta.url), 'utf8');
  const prepare = await readFile(new URL('../app/api/nexus/spend/prepare/route.ts', import.meta.url), 'utf8');
  assert.match(page, /prices=\{spendPrices\(products\)\}/);
  assert.match(prepare, /pendingSpendData\(spendIntent\(product, newIdempotencyKey\(\)\)\)/);
  assert.doesNotMatch(prepare, /expectedAmount:/);
});

test('確認画面の設定: 形を確かめ、問題のある名前だけを返す', () => {
  const ok = {
    NEXUS_BASE_URL: 'https://nexus.example.test',
    NEXUS_CHECKOUT_ID: 'chk_XXXXXXXX',
    NEXUS_CHECKOUT_RETURN_URI: 'https://app.example.test/buy',
    SAMPLE_CHECKOUT_PRODUCT_ID: 'product-c',
  };
  assert.deepEqual(app.checkoutConfigProblems(ok), []);
  assert.deepEqual(app.checkoutConfigProblems({}), ['NEXUS_BASE_URL', 'NEXUS_CHECKOUT_ID', 'NEXUS_CHECKOUT_RETURN_URI', 'SAMPLE_CHECKOUT_PRODUCT_ID']);
  assert.deepEqual(app.checkoutConfigProblems({ ...ok, NEXUS_CHECKOUT_RETURN_URI: 'https://app.example.test/buy?x=1' }), ['NEXUS_CHECKOUT_RETURN_URI']);
  assert.deepEqual(app.checkoutConfigProblems({ ...ok, NEXUS_CHECKOUT_RETURN_URI: 'http://app.example.test/buy' }), ['NEXUS_CHECKOUT_RETURN_URI']);
});
test('基底の URL: https・末尾の / なし・query なし', () => {
  assert.equal(app.isHttpsBase('https://nexus.example.test'), true);
  assert.equal(app.isHttpsBase('https://nexus.example.test/base'), true);
  for (const v of ['https://nexus.example.test/', 'http://nexus.example.test', 'https://nexus.example.test' + '?x', 'nexus', '', undefined]) {
    assert.equal(app.isHttpsBase(v), false, String(v));
  }
});
test('戻り先: https で ? と # を含まない', () => {
  assert.equal(app.isReturnUri('https://app.example.test/buy'), true);
  for (const v of ['https://app.example.test/buy#x', 'https://app.example.test/buy?', 'http://app.example.test/buy', 'buy', undefined]) {
    assert.equal(app.isReturnUri(v), false, String(v));
  }
});

test('Cookie のヘッダーから名前で読む', () => {
  const h = 'a=1; __Host-nexus_token=abc=def; b=2';
  assert.equal(app.readCookie(h, '__Host-nexus_token'), 'abc=def');
  assert.equal(app.readCookie(h, 'b'), '2');
  assert.equal(app.readCookie(h, 'c'), undefined);
  assert.equal(app.readCookie(null, 'a'), undefined);
});
test('Origin: 自分のオリジンと同じときだけ true', () => {
  const req = (origin) => new Request('https://app.example.test/api/nexus/spend', { method: 'POST', headers: origin ? { Origin: origin } : {} });
  assert.equal(app.isSameOrigin(req('https://app.example.test')), true);
  assert.equal(app.isSameOrigin(req('https://evil.example.test')), false);
  assert.equal(app.isSameOrigin(req('null')), false);
  assert.equal(app.isSameOrigin(req(null)), false);
});
test('応答: JSON は no-store で、Set-Cookie を 1 つずつ付ける', async () => {
  const res = app.jsonResponse({ kind: 'x' }, 201, ['a=1', null, 'b=2']);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(res.headers.getSetCookie(), ['a=1', 'b=2']);
  assert.deepEqual(await res.json(), { kind: 'x' });
  const r2 = app.seeOther('/x', ['c=3']);
  assert.equal(r2.status, 303);
  assert.equal(r2.headers.get('Location'), '/x');
  assert.deepEqual(r2.headers.getSetCookie(), ['c=3']);
});

test('購入の意図: Cookie の中身と往復し、形の誤りは null', () => {
  const p = { productId: 'product-ta', expectedAmount: 10, idempotencyKey: 'k'.repeat(32) };
  const data = app.pendingSpendData(p);
  assert.deepEqual(data, { productId: 'product-ta', expectedAmount: '10', idempotencyKey: 'k'.repeat(32) });
  assert.deepEqual(app.parsePendingSpend(data), p);
  assert.equal(app.parsePendingSpend(null), null);
  assert.equal(app.parsePendingSpend({ ...data, expectedAmount: '0' }), null);
  assert.equal(app.parsePendingSpend({ ...data, idempotencyKey: '' }), null);
});
test('消費の結果: 200 は渡す、0・500・503 は残す、401 は残してやり直す、ほかは捨てる', () => {
  assert.deepEqual(app.spendOutcome({ kind: 'ok', txId: 'tx_XXXXXXXX', amount: 10, balanceAfter: 90, createdAt: 'x' }), { kind: 'delivered', keepPending: false });
  for (const status of [0, 500, 503]) {
    assert.deepEqual(app.spendOutcome({ kind: 'failed', status, code: '', requestId: '' }), { kind: 'retry', keepPending: true });
  }
  assert.deepEqual(app.spendOutcome({ kind: 'failed', status: 401, code: 'invalid_token', requestId: '' }), { kind: 'relogin', keepPending: true });
  for (const [status, code] of [[400, 'invalid_request'], [402, 'insufficient_balance'], [403, 'scope_not_granted'], [409, 'idempotency_conflict']]) {
    assert.deepEqual(app.spendOutcome({ kind: 'failed', status, code, requestId: '' }), { kind: 'failed', code, keepPending: false });
  }
});
test('消費の結果: 画面に返す形に balanceAfter を含めない', () => {
  const o = app.spendOutcome({ kind: 'ok', txId: 'tx_XXXXXXXX', amount: 10, balanceAfter: 90, createdAt: 'x' });
  assert.equal(JSON.stringify(o).includes('90'), false);
});

test('確認画面の戻り: deliver と refunded だけ pending の Cookie を消す', () => {
  assert.deepEqual(app.checkoutOutcome({ kind: 'deliver', productId: 'p', receipt: 'rcp_XXXXXXXX' }), { body: { kind: 'deliver' }, clearPending: true });
  assert.deepEqual(app.checkoutOutcome({ kind: 'refunded', productId: 'p', receipt: 'rcp_XXXXXXXX' }), { body: { kind: 'refunded' }, clearPending: true });
  for (const r of [{ kind: 'not_paid' }, { kind: 'rejected' }, { kind: 'retry_later', status: 503 }, { kind: 'lookup_failed', status: 401, code: 'invalid_client' }]) {
    assert.deepEqual(app.checkoutOutcome(r), { body: { kind: r.kind }, clearPending: false });
  }
});
test('確認画面の戻り: 画面に返す形に receipt・商品を含めない', () => {
  const o = app.checkoutOutcome({ kind: 'deliver', productId: 'product-c', receipt: 'rcp_XXXXXXXX' });
  assert.equal(JSON.stringify(o.body), '{"kind":"deliver"}');
});
test('確認画面の戻りの本文: 3 項目が文字列か null のときだけ読む', () => {
  assert.deepEqual(app.parseCheckoutReturnBody({ state: 's', result: 'paid', receipt: 'r' }), { state: 's', result: 'paid', receipt: 'r' });
  assert.deepEqual(app.parseCheckoutReturnBody({ state: null, result: 'cancelled', receipt: null }), { state: null, result: 'cancelled', receipt: null });
  for (const b of [null, [], 'x', { state: 1, result: 'paid', receipt: null }, { state: 's', result: 'paid' }]) {
    assert.equal(app.parseCheckoutReturnBody(b), null, JSON.stringify(b));
  }
});

test('おみくじ: 乱数の端でも決まった中から選ぶ', () => {
  assert.equal(app.pickFortune(() => 0), app.FORTUNES[0]);
  assert.equal(app.pickFortune(() => 0.9999999), app.FORTUNES[app.FORTUNES.length - 1]);
  assert.equal(app.pickFortune(() => 1), app.FORTUNES[app.FORTUNES.length - 1]);
});
test('知らせ: 決まった印だけを文に置き換える', () => {
  assert.equal(typeof app.noticeOf('login_required'), 'string');
  for (const c of ['unknown', '__proto__', 'toString', ['login_required'], undefined]) assert.equal(app.noticeOf(c), null);
});
