// 付録 A の部品(lib/nexus.ts・public/nexus-checkout-return.js)の単体テスト。本物の NEXUS には送らない(fetch を差し替える)。値はすべて形だけの作り物。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const BASE = 'https://nexus.example.test';
const FAKE_CLIENT_ID = 'cl_' + 'A'.repeat(22);
const FAKE_SECRET = 'B'.repeat(43);
const FAKE_SUB = 'sub_' + 'C'.repeat(22);
const FAKE_RECEIPT = 'rcp_' + 'D'.repeat(22);
const FAKE_CHECKOUT = 'chk_' + 'E'.repeat(22);
const RETURN_URI = 'https://app.example.test/buy';
process.env.NEXUS_BASE_URL = BASE;
process.env.NEXUS_CLIENT_ID = FAKE_CLIENT_ID;
process.env.NEXUS_CLIENT_SECRET = FAKE_SECRET;
process.env.NEXUS_REDIRECT_URI = 'https://app.example.test/callback';
process.env.APP_COOKIE_SECRET = randomBytes(32).toString('base64');
process.env.NEXUS_CHECKOUT_ID = FAKE_CHECKOUT;
process.env.NEXUS_CHECKOUT_RETURN_URI = RETURN_URI;

const kit = await import(new URL('../lib/nexus.ts', import.meta.url));

let calls = [];
let handler = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init });
  const r = handler(String(url), init);
  if (r instanceof Error) throw r;
  return r;
};
const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const reset = (h) => { calls = []; handler = h; };
const cookieValue = (setCookie) => setCookie.split(';')[0].split('=').slice(1).join('=');

// ---- A.1 ----
test('A.1 buildAuthorizeUrl は 7 項目', () => {
  const p = kit.createPendingAuthorization();
  const u = new URL(kit.buildAuthorizeUrl(p, 'identity:read gold:spend'));
  assert.equal(u.origin + u.pathname, `${BASE}/oauth/sandbox/authorize`);
  assert.deepEqual([...u.searchParams.keys()].sort(), ['client_id', 'code_challenge', 'code_challenge_method', 'redirect_uri', 'response_type', 'scope', 'state']);
});

// ---- A.2 ----
test('A.2 identity 200', async () => {
  reset(() => json(200, { sub: FAKE_SUB, anonymous: false }));
  const r = await kit.fetchIdentity('tok');
  assert.deepEqual(r, { kind: 'ok', sub: FAKE_SUB, anonymous: false });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${BASE}/api/wallet/sandbox/identity`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.equal(calls[0].init.body, undefined);
});
test('A.2 identity 200 で形が違えば unexpected_response', async () => {
  reset(() => json(200, { sub: 1, anonymous: false }));
  assert.equal((await kit.fetchIdentity('tok')).code, 'unexpected_response');
  reset(() => new Response('not json', { status: 200 }));
  assert.equal((await kit.fetchIdentity('tok')).code, 'unexpected_response');
});
test('A.2 identity 403 は code と requestId を読む', async () => {
  reset(() => json(403, { error: { code: 'scope_not_granted', message: 'x', requestId: 'req_x' } }));
  assert.deepEqual(await kit.fetchIdentity('tok'), { kind: 'failed', status: 403, code: 'scope_not_granted', requestId: 'req_x' });
});
test('A.2 identity 405 本文なし・通信の失敗', async () => {
  reset(() => new Response(null, { status: 405 }));
  assert.deepEqual(await kit.fetchIdentity('tok'), { kind: 'failed', status: 405, code: '', requestId: '' });
  reset(() => new Error('net'));
  assert.deepEqual(await kit.fetchIdentity('tok'), { kind: 'failed', status: 0, code: 'network_error', requestId: '' });
});

// ---- A.3 ----
const basicOf = (init) => Buffer.from(init.headers.Authorization.replace(/^Basic /, ''), 'base64').toString('utf8');
test('A.3 照会 1(receipt)の要求の形', async () => {
  reset(() => json(200, { found: false }));
  const r = await kit.lookupPurchase({ receipt: FAKE_RECEIPT });
  assert.deepEqual(r, { kind: 'ok', lookup: { found: false } });
  assert.equal(calls[0].url, `${BASE}/api/wallet/sandbox/purchases/lookup`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(basicOf(calls[0].init), `${FAKE_CLIENT_ID}:${FAKE_SECRET}`);
  assert.deepEqual(JSON.parse(calls[0].init.body), { receipt: FAKE_RECEIPT });
});
test('A.3 照会 1(txId と sub)', async () => {
  reset(() => json(200, { found: true, productId: 'p1', createdAt: '2026-01-01T00:00:00.000Z', refund: 'none', sameUser: true }));
  const r = await kit.lookupPurchase({ txId: 'tx_XXXXXXXX' }, FAKE_SUB);
  assert.deepEqual(JSON.parse(calls[0].init.body), { txId: 'tx_XXXXXXXX', sub: FAKE_SUB });
  assert.deepEqual(r, { kind: 'ok', lookup: { found: true, productId: 'p1', createdAt: '2026-01-01T00:00:00.000Z', refund: 'none', sameUser: true } });
});
test('A.3 照会 1 sub なしでは sameUser を付けない', async () => {
  reset(() => json(200, { found: true, productId: 'p1', createdAt: '2026-01-01T00:00:00.000Z', refund: 'partial' }));
  const r = await kit.lookupPurchase({ receipt: FAKE_RECEIPT });
  assert.equal('sameUser' in r.lookup, false);
  assert.equal(r.lookup.refund, 'partial');
});
test('A.3 照会 1 の形の誤りは unexpected_response', async () => {
  for (const body of [{ found: true }, { found: 'yes' }, { found: true, productId: 'p', createdAt: 'x', refund: 'some' }, { found: true, productId: 'p', createdAt: 'x', refund: 'none', sameUser: 'y' }, []]) {
    reset(() => json(200, body));
    assert.equal((await kit.lookupPurchase({ receipt: FAKE_RECEIPT })).code, 'unexpected_response');
  }
});
test('A.3 401 invalid_client・403 grant_unavailable・503', async () => {
  reset(() => json(401, { error: { code: 'invalid_client', message: 'm', requestId: 'r1' } }, { 'WWW-Authenticate': 'Basic realm="nexus-oauth"' }));
  assert.deepEqual(await kit.lookupPurchase({ receipt: FAKE_RECEIPT }), { kind: 'failed', status: 401, code: 'invalid_client', requestId: 'r1' });
  reset(() => json(403, { error: { code: 'grant_unavailable', message: 'm', requestId: 'r2' } }));
  assert.equal((await kit.fetchHoldings(FAKE_SUB, 'p1')).code, 'grant_unavailable');
  reset(() => json(503, { error: { code: 'temporarily_unavailable', message: 'm', requestId: 'r3' } }, { 'Retry-After': '1' }));
  assert.equal((await kit.fetchHoldings(FAKE_SUB, 'p1')).status, 503);
});
test('A.3 照会 2 の要求と応答', async () => {
  reset(() => json(200, { productId: 'p1', count: 4, capped: false, lastPurchasedAt: '2026-01-01T00:00:00.000Z' }));
  const r = await kit.fetchHoldings(FAKE_SUB, 'p1');
  assert.equal(calls[0].url, `${BASE}/api/wallet/sandbox/purchases/holdings`);
  assert.deepEqual(JSON.parse(calls[0].init.body), { sub: FAKE_SUB, productId: 'p1' });
  assert.deepEqual(r, { kind: 'ok', holdings: { productId: 'p1', count: 4, capped: false, lastPurchasedAt: '2026-01-01T00:00:00.000Z' } });
  reset(() => json(200, { productId: 'p1', count: 0, capped: false, lastPurchasedAt: null }));
  assert.equal((await kit.fetchHoldings(FAKE_SUB, 'p1')).holdings.lastPurchasedAt, null);
  reset(() => json(200, { productId: 'p1', count: '1', capped: false, lastPurchasedAt: null }));
  assert.equal((await kit.fetchHoldings(FAKE_SUB, 'p1')).code, 'unexpected_response');
});

// ---- A.4 ----
const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;
test('A.4 startServerCheckout: query は 4 つ・state は 43 文字・Cookie に state と商品', () => {
  const r = kit.startServerCheckout('p1');
  const u = new URL(r.location);
  assert.equal(u.origin + u.pathname, `${BASE}/oauth/sandbox/checkout`);
  assert.deepEqual([...u.searchParams.keys()], ['checkout_id', 'product_id', 'return_uri', 'state']);
  assert.equal(u.searchParams.get('checkout_id'), FAKE_CHECKOUT);
  assert.equal(u.searchParams.get('return_uri'), RETURN_URI);
  assert.match(u.searchParams.get('state'), BASE64URL_43);
  assert.match(r.setCookie, /^__Host-nexus_pending_checkout=[^;]+; Max-Age=3600; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  const opened = kit.openCookie(kit.PENDING_CHECKOUT_COOKIE, cookieValue(r.setCookie));
  assert.deepEqual(opened, { state: u.searchParams.get('state'), productId: 'p1' });
  const r2 = kit.startServerCheckout('p1');
  assert.notEqual(new URL(r2.location).searchParams.get('state'), u.searchParams.get('state'));
});

function pendingFor(productId) {
  const r = kit.startServerCheckout(productId);
  return { state: new URL(r.location).searchParams.get('state'), cookie: cookieValue(r.setCookie) };
}
const found = (extra = {}) => json(200, { found: true, productId: 'p1', createdAt: '2026-01-01T00:00:00.000Z', refund: 'none', ...extra });

test('A.4 confirm: Cookie なし・state 違い・state なしは rejected(照会しない)', async () => {
  const p = pendingFor('p1');
  reset(() => found());
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, undefined), { kind: 'rejected' });
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: 'x'.repeat(43), result: 'paid', receipt: FAKE_RECEIPT }, p.cookie), { kind: 'rejected' });
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: null, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie), { kind: 'rejected' });
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie + 'A'), { kind: 'rejected' });
  assert.equal(calls.length, 0);
});
test('A.4 confirm: cancelled・failed・receipt なしは not_paid(照会しない)', async () => {
  const p = pendingFor('p1');
  reset(() => found());
  for (const ret of [{ result: 'cancelled', receipt: null }, { result: 'failed', receipt: null }, { result: 'paid', receipt: null }, { result: 'paid', receipt: '' }]) {
    assert.deepEqual(await kit.confirmCheckoutReturn({ state: p.state, ...ret }, p.cookie), { kind: 'not_paid' });
  }
  assert.equal(calls.length, 0);
});
test('A.4 confirm: 見つかり商品が同じなら deliver(sub なし)', async () => {
  const p = pendingFor('p1');
  reset(() => found());
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie), { kind: 'deliver', productId: 'p1', receipt: FAKE_RECEIPT });
  assert.deepEqual(JSON.parse(calls[0].init.body), { receipt: FAKE_RECEIPT });
});
test('A.4 confirm: sub ありは sameUser が true のときだけ deliver', async () => {
  const p = pendingFor('p1');
  reset(() => found({ sameUser: true }));
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie, FAKE_SUB)).kind, 'deliver');
  assert.deepEqual(JSON.parse(calls[0].init.body), { receipt: FAKE_RECEIPT, sub: FAKE_SUB });
  reset(() => found({ sameUser: false }));
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie, FAKE_SUB)).kind, 'rejected');
  reset(() => found());
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie, FAKE_SUB)).kind, 'rejected');
});
test('A.4 confirm: found false・商品違いは rejected、全部の返金は refunded、一部は deliver', async () => {
  const p = pendingFor('p1');
  reset(() => json(200, { found: false }));
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie)).kind, 'rejected');
  reset(() => found({ productId: 'p2' }));
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie)).kind, 'rejected');
  reset(() => found({ refund: 'full' }));
  assert.deepEqual(await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie), { kind: 'refunded', productId: 'p1', receipt: FAKE_RECEIPT });
  reset(() => found({ refund: 'partial' }));
  assert.equal((await kit.confirmCheckoutReturn({ state: p.state, result: 'paid', receipt: FAKE_RECEIPT }, p.cookie)).kind, 'deliver');
});
test('A.4 confirm: 500・503・通信の失敗は retry_later、400・401・403 は lookup_failed', async () => {
  const p = pendingFor('p1');
  const ret = { state: p.state, result: 'paid', receipt: FAKE_RECEIPT };
  reset(() => json(500, { error: { code: 'server_error', message: 'm', requestId: 'r' } }));
  assert.deepEqual(await kit.confirmCheckoutReturn(ret, p.cookie), { kind: 'retry_later', status: 500 });
  reset(() => json(503, { error: { code: 'temporarily_unavailable', message: 'm', requestId: 'r' } }));
  assert.deepEqual(await kit.confirmCheckoutReturn(ret, p.cookie), { kind: 'retry_later', status: 503 });
  reset(() => new Error('net'));
  assert.deepEqual(await kit.confirmCheckoutReturn(ret, p.cookie), { kind: 'retry_later', status: 0 });
  for (const [s, c] of [[400, 'invalid_request'], [401, 'invalid_client'], [403, 'app_unavailable']]) {
    reset(() => json(s, { error: { code: c, message: 'm', requestId: 'r' } }));
    assert.deepEqual(await kit.confirmCheckoutReturn(ret, p.cookie), { kind: 'lookup_failed', status: s, code: c });
  }
});
test('A.4 confirm: 期限の切れた Cookie は rejected', async () => {
  const p = pendingFor('p1');
  const now = Math.floor(Date.now() / 1000);
  assert.equal(kit.openCookie(kit.PENDING_CHECKOUT_COOKIE, p.cookie, now + 3601), null);
  assert.notEqual(kit.openCookie(kit.PENDING_CHECKOUT_COOKIE, p.cookie, now + 3599), null);
  assert.equal(kit.openCookie(kit.PENDING_AUTH_COOKIE, p.cookie), null); // 別の名前の Cookie としては開けない
});

// ---- A.4 のブラウザの JavaScript ----
test('A.4 ブラウザ: fragment を消してから、同じオリジンへ POST', async () => {
  const src = readFileSync(new URL('../public/nexus-checkout-return.js', import.meta.url), 'utf8');
  const order = [];
  const posted = [];
  const ctx = {
    URLSearchParams,
    JSON,
    location: { hash: `#state=${'S'.repeat(43)}&result=paid&receipt=${FAKE_RECEIPT}`, pathname: '/buy' },
    history: { replaceState: (_a, _b, url) => { order.push('replace'); ctx.location.hash = ''; ctx.replacedTo = url; } },
    fetch: async (url, init) => { order.push('fetch'); posted.push({ url, init }); return { ok: true, json: async () => ({ kind: 'deliver' }) }; },
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.sendCheckoutReturn = sendCheckoutReturn;', ctx);
  const out = await ctx.sendCheckoutReturn();
  assert.deepEqual(order, ['replace', 'fetch']);
  assert.equal(ctx.replacedTo, '/buy');
  assert.equal(posted[0].url, '/api/nexus/checkout-return');
  assert.equal(posted[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(posted[0].init.body), { state: 'S'.repeat(43), result: 'paid', receipt: FAKE_RECEIPT });
  assert.deepEqual({ ...out }, { kind: 'deliver' });
  ctx.location.hash = '';
  assert.equal(await ctx.sendCheckoutReturn(), null);
  ctx.location.hash = '#state=x&result=cancelled';
  await ctx.sendCheckoutReturn();
  assert.deepEqual(JSON.parse(posted[1].init.body), { state: 'x', result: 'cancelled', receipt: null });
});

// ---- A.5 ----
test('A.5 連携の管理の URL は client_id だけ', () => {
  const u = new URL(kit.buildConnectionsUrl());
  assert.equal(u.origin + u.pathname, `${BASE}/oauth/sandbox/connections`);
  assert.deepEqual([...u.searchParams.entries()], [['client_id', FAKE_CLIENT_ID]]);
});
test('A.5 ログアウトは 4 つの Cookie を Max-Age=0 で消す', () => {
  const list = kit.logoutSetCookies();
  assert.deepEqual(list.map((h) => h.split('=')[0]), ['__Host-nexus_token', '__Host-nexus_pending_auth', '__Host-nexus_pending_spend', '__Host-nexus_pending_checkout']);
  for (const h of list) assert.match(h, /^__Host-[a-z_]+=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  assert.equal(typeof kit.LOGOUT_NOTICE, 'string');
  assert.ok(kit.LOGOUT_NOTICE.includes('NEXUS'));
});
test('A.5 ログアウトの後の authorize は戻りの印を 1 つだけ足す', () => {
  const p = kit.createPendingAuthorization();
  const u = new URL(kit.buildAuthorizeUrlAfterLogout(p, 'identity:read'));
  assert.equal(u.searchParams.getAll('nexus_show_consent').length, 1);
  assert.equal(u.searchParams.get('nexus_show_consent'), '1');
  assert.equal([...u.searchParams.keys()].length, 8);
  for (const k of new Set(u.searchParams.keys())) assert.equal(u.searchParams.getAll(k).length, 1);
  assert.equal(u.searchParams.get('state'), p.state);
});
