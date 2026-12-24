import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// 設定(値は環境変数から読む。コード・リポジトリに書かない)
const NEXUS_BASE_URL = process.env.NEXUS_BASE_URL ?? ''; // <NEXUSの基底URL>
const NEXUS_ENV = 'sandbox'; // {env}
const CLIENT_ID = process.env.NEXUS_CLIENT_ID ?? ''; // <CLIENT_ID>
const CLIENT_SECRET = process.env.NEXUS_CLIENT_SECRET ?? ''; // <CLIENT_SECRET>(サーバーだけで持つ)
const REDIRECT_URI = process.env.NEXUS_REDIRECT_URI ?? ''; // <REDIRECT_URI>
const EXPECTED_ISS = `${NEXUS_BASE_URL}/oauth/${NEXUS_ENV}`;
const REQUEST_TIMEOUT_MS = 10_000; // 1 回の要求のタイムアウトの目安(8.2。NEXUS は保証しない)

// ---- 3.2 PKCE と state ----
export interface PendingAuthorization {
  state: string;
  codeVerifier: string;
  expectedIss: string;
}

export function createPendingAuthorization(): PendingAuthorization {
  return {
    state: randomBytes(32).toString('base64url'),
    codeVerifier: randomBytes(32).toString('base64url'), // 43 文字
    expectedIss: EXPECTED_ISS,
  };
}

export function codeChallengeOf(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
}

// ---- 3.1 authorize の URL ----
// pending は、利用者のブラウザのセッションに束縛して保存しておく(サーバー側のセッション、または 5.1 の Cookie)。
export function buildAuthorizeUrl(pending: PendingAuthorization, scope: string): string {
  const url = new URL(`${NEXUS_BASE_URL}/oauth/${NEXUS_ENV}/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', CLIENT_ID);
  url.searchParams.set('redirect_uri', REDIRECT_URI);
  url.searchParams.set('scope', scope);
  url.searchParams.set('state', pending.state);
  url.searchParams.set('code_challenge', codeChallengeOf(pending.codeVerifier));
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

// ---- 3.3 コールバックでの照合 ----
export type CallbackResult =
  | { kind: 'code'; code: string }
  | { kind: 'error'; error: string }
  | { kind: 'rejected' }; // state・iss の不一致。処理を中止する

export function checkCallback(query: URLSearchParams, pending: PendingAuthorization | null): CallbackResult {
  if (!pending) return { kind: 'rejected' };
  if (query.getAll('state').length !== 1 || query.get('state') !== pending.state) return { kind: 'rejected' };
  if (query.getAll('iss').length !== 1 || query.get('iss') !== pending.expectedIss) return { kind: 'rejected' };
  const error = query.get('error');
  if (error !== null) return { kind: 'error', error };
  const code = query.get('code');
  if (code === null || code === '') return { kind: 'rejected' };
  return { kind: 'code', code };
}

// ---- 4 トークンの発行 ----
export type TokenResult =
  | { kind: 'ok'; accessToken: string; expiresIn: number; scope: string }
  | { kind: 'restart_authorize'; status: number; error: string } // authorize からやり直す
  | { kind: 'fix_request'; status: number; error: string }; // 要求・設定を直す

export async function exchangeCode(code: string, codeVerifier: string): Promise<TokenResult> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  });
  const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`, 'utf8').toString('base64');
  const res = await fetch(`${NEXUS_BASE_URL}/oauth/${NEXUS_ENV}/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), // 時間切れは例外になる。同じ認可コードは送り直さない(4.3)
  });
  if (res.status === 200) {
    const json = (await res.json()) as { access_token: string; expires_in: number; scope: string };
    return { kind: 'ok', accessToken: json.access_token, expiresIn: json.expires_in, scope: json.scope };
  }
  const error = await readOAuthError(res);
  // 同じ認可コードは、どの場合も送り直さない(4.3)。
  if (res.status === 400 && error === 'invalid_grant') return { kind: 'restart_authorize', status: res.status, error };
  if (res.status >= 500) return { kind: 'restart_authorize', status: res.status, error };
  return { kind: 'fix_request', status: res.status, error };
}

async function readOAuthError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: unknown };
    return typeof json.error === 'string' ? json.error : '';
  } catch {
    return ''; // 404・405 は本文なし
  }
}

// ---- 6・7 消費 API と再送 ----
export function newIdempotencyKey(): string {
  return randomBytes(16).toString('hex'); // 32 文字。購入の意図と一緒に保存しておく
}

export interface SpendRequest {
  productId: string;
  expectedAmount: number; // 商品の価格(正の整数)
  idempotencyKey: string;
}

export type SpendResult =
  | { kind: 'ok'; txId: string; amount: number; balanceAfter: number; createdAt: string }
  | { kind: 'failed'; status: number; code: string; requestId: string }; // 送り直さない(7.3)

const RETRIABLE_SPEND_STATUS = new Set([500, 503]);

export async function spendWithRetry(
  accessToken: string,
  req: SpendRequest,
  maxAttempts = 3,
): Promise<SpendResult> {
  let lastFailure: SpendResult = { kind: 'failed', status: 0, code: 'network_error', requestId: '' };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const backoffMs = attempt * 1000; // 待ち時間の目安: 1 秒、2 秒(8.2)
    let res: Response;
    try {
      res = await fetch(`${NEXUS_BASE_URL}/api/wallet/${NEXUS_ENV}/spend`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        // 3 項目ちょうど。再送でも同じキー・同じ内容にする
        body: JSON.stringify({
          productId: req.productId,
          expectedAmount: req.expectedAmount,
          idempotencyKey: req.idempotencyKey,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      // 通信の失敗・時間切れ: 同じキーで送り直す
      lastFailure = { kind: 'failed', status: 0, code: 'network_error', requestId: '' };
      if (attempt < maxAttempts) await sleep(backoffMs);
      continue;
    }
    if (res.status === 200) {
      const json = (await res.json()) as { txId: string; amount: number; balanceAfter: number; createdAt: string };
      return { kind: 'ok', txId: json.txId, amount: json.amount, balanceAfter: json.balanceAfter, createdAt: json.createdAt };
    }
    const failure = await readSpendError(res);
    // 401 は 9.4(キーを残して authorize からやり直す)。ほかの 4xx は、このキーを捨てる(7.3)。
    if (!RETRIABLE_SPEND_STATUS.has(res.status)) return failure;
    lastFailure = failure;
    const retryAfterSec = Number(res.headers.get('Retry-After') ?? '1');
    const retryAfterMs = Math.max(1, Number.isFinite(retryAfterSec) ? retryAfterSec : 1) * 1000;
    if (attempt < maxAttempts) await sleep(Math.max(backoffMs, retryAfterMs));
  }
  return lastFailure;
}

async function readSpendError(res: Response): Promise<SpendResult> {
  try {
    const json = (await res.json()) as { error?: { code?: unknown; requestId?: unknown } };
    return {
      kind: 'failed',
      status: res.status,
      code: typeof json.error?.code === 'string' ? json.error.code : '',
      requestId: typeof json.error?.requestId === 'string' ? json.error.requestId : '',
    };
  } catch {
    return { kind: 'failed', status: res.status, code: '', requestId: '' };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- 5.1 暗号化した HttpOnly の Cookie(データベースのない構成。Decision 081) ----
// 秘密は、暗号論的な乱数で作った 32 バイト以上を Base64 にして、環境変数(読めない種類)に置く。
// client_secret とは別にする。値をコード・リポジトリ・ログに書かない。
const COOKIE_SECRET_BASE64 = process.env.APP_COOKIE_SECRET ?? ''; // <COOKIE_SECRET>
const COOKIE_SECRET_MIN_BYTES = 32;
const COOKIE_MAX_BYTES = 4096; // Cookie 1 つの目安。超えたら置かない(必須の確かめ)
const TOKEN_COOKIE_MAX_AGE_SEC = 600; // expires_in(600 秒)以下
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export const TOKEN_COOKIE = '__Host-nexus_token'; // __Host- は推奨
export const PENDING_AUTH_COOKIE = '__Host-nexus_pending_auth'; // 3.2 の state・code_verifier・期待する iss
export const PENDING_SPEND_COOKIE = '__Host-nexus_pending_spend'; // 7.1 の購入の意図とキー

function cookieKey(): Buffer {
  const secret = Buffer.from(COOKIE_SECRET_BASE64, 'base64');
  if (secret.length < COOKIE_SECRET_MIN_BYTES) throw new Error('cookie secret is too short');
  return createHash('sha256').update(secret).digest(); // 秘密を鍵の素にして、32 バイトの鍵を作る
}

// Set-Cookie ヘッダーの値を返す。大きすぎるときは null(Cookie に置かず、失敗として扱う。黙って切らない)。
export function sealCookie(
  name: string,
  data: Record<string, string>,
  maxAgeSec: number,
  nowSec = Math.floor(Date.now() / 1000),
): string | null {
  if (!Number.isInteger(maxAgeSec) || maxAgeSec <= 0) return null;
  const plain = JSON.stringify({ d: data, e: nowSec + maxAgeSec }); // 中身に期限を入れる
  const nonce = randomBytes(NONCE_BYTES); // 暗号化のたびに新しく作る
  const cipher = createCipheriv('aes-256-gcm', cookieKey(), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(name, 'utf8')); // Cookie の名前に結び付ける
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const value = Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
  const header = `${name}=${value}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=Lax`;
  if (Buffer.byteLength(header, 'utf8') > COOKIE_MAX_BYTES) return null;
  return header;
}

// 取り出せない(改ざん・鍵の違い・形の誤り・期限切れ)ときは null。null なら、値がないものとして扱う。
export function openCookie(
  name: string,
  value: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): Record<string, string> | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, 'base64url');
    if (raw.length <= NONCE_BYTES + TAG_BYTES) return null;
    const decipher = createDecipheriv('aes-256-gcm', cookieKey(), raw.subarray(0, NONCE_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(name, 'utf8'));
    decipher.setAuthTag(raw.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    const plain = Buffer.concat([
      decipher.update(raw.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(plain) as { d?: unknown; e?: unknown };
    if (typeof parsed.e !== 'number' || parsed.e <= nowSec) return null; // 期限切れ
    if (typeof parsed.d !== 'object' || parsed.d === null) return null;
    const data: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.d)) {
      if (typeof v !== 'string') return null;
      data[k] = v;
    }
    return data;
  } catch {
    return null;
  }
}

// ログアウトで消す。
export function clearCookie(name: string): string {
  return `${name}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

// トークン用(中身はトークンと期限だけ。sub・匿名の一時識別子は入れない)。
export function sealTokenCookie(accessToken: string, expiresIn: number): string | null {
  return sealCookie(TOKEN_COOKIE, { accessToken }, Math.min(expiresIn, TOKEN_COOKIE_MAX_AGE_SEC));
}

export function openTokenCookie(value: string | undefined): string | null {
  return openCookie(TOKEN_COOKIE, value)?.accessToken ?? null;
}

// ---- A.2 識別情報 API(5.4・8.3) ----
// status が 0 は通信の失敗。code の network_error・unexpected_response は、このサンプルの印(NEXUS のコードではない)。
export type ApiFailure = { kind: 'failed'; status: number; code: string; requestId: string };

export type IdentityResult = { kind: 'ok'; sub: string; anonymous: boolean } | ApiFailure;

// トークンを取ったら 1 回だけ呼び、トークンの寿命(600 秒)の間は結果を使い回す(5.4 の勧め)。
// sub は、ログ・画面・Cookie に出さない。anonymous が true の一時識別子は保存しない(5.4)。
export async function fetchIdentity(accessToken: string): Promise<IdentityResult> {
  let res: Response;
  try {
    res = await fetch(`${NEXUS_BASE_URL}/api/wallet/${NEXUS_ENV}/identity`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { kind: 'failed', status: 0, code: 'network_error', requestId: '' };
  }
  if (res.status !== 200) return readApiError(res); // 401 は 9.4、403 は 9.5、500・503 は送り直してよい(8.3)
  const json = await readJsonObject(res);
  if (json === null || typeof json.sub !== 'string' || typeof json.anonymous !== 'boolean') {
    return unexpectedResponse(res.status);
  }
  return { kind: 'ok', sub: json.sub, anonymous: json.anonymous };
}

// エラーの本文 {"error": {"code", "message", "requestId"}} から、code と requestId を読む(判断に message は使わない)。
async function readApiError(res: Response): Promise<ApiFailure> {
  const json = await readJsonObject(res);
  const error = json?.error as { code?: unknown; requestId?: unknown } | undefined;
  return {
    kind: 'failed',
    status: res.status,
    code: typeof error?.code === 'string' ? error.code : '',
    requestId: typeof error?.requestId === 'string' ? error.requestId : '',
  };
}

async function readJsonObject(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const json: unknown = await res.json();
    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function unexpectedResponse(status: number): ApiFailure {
  return { kind: 'failed', status, code: 'unexpected_response', requestId: '' };
}

// ---- A.3 取引の照会(13 節・8.4。サーバーから client_secret の Basic で呼ぶ) ----
export type PurchaseLookup =
  | { found: false }
  | { found: true; productId: string; createdAt: string; refund: 'none' | 'partial' | 'full'; sameUser?: boolean };

export type LookupResult = { kind: 'ok'; lookup: PurchaseLookup } | ApiFailure;

export interface PurchaseHoldings {
  productId: string;
  count: number; // 返金を全部した購入は数えない
  capped: boolean; // true なら、51 件目より後は数えていない(13.4)
  lastPurchasedAt: string | null; // 0 件なら null
}

export type HoldingsResult = { kind: 'ok'; holdings: PurchaseHoldings } | ApiFailure;

// 照会 1: receipt(確認画面の戻り。12.4)か txId(消費 API の応答。6.2)の、どちらか 1 つ。
// sub(5.4)を添えると、sameUser が返る(13.3)。
export async function lookupPurchase(
  target: { receipt: string } | { txId: string },
  sub?: string,
): Promise<LookupResult> {
  const body: Record<string, string> = 'receipt' in target ? { receipt: target.receipt } : { txId: target.txId };
  if (sub !== undefined) body.sub = sub;
  const res = await postPurchases('lookup', body);
  if (res.kind === 'failed') return res;
  const json = res.json;
  if (json.found === false) return { kind: 'ok', lookup: { found: false } };
  if (
    json.found !== true ||
    typeof json.productId !== 'string' ||
    typeof json.createdAt !== 'string' ||
    (json.refund !== 'none' && json.refund !== 'partial' && json.refund !== 'full') ||
    (json.sameUser !== undefined && typeof json.sameUser !== 'boolean')
  ) {
    return unexpectedResponse(200);
  }
  const lookup: PurchaseLookup = {
    found: true,
    productId: json.productId,
    createdAt: json.createdAt,
    refund: json.refund,
  };
  if (typeof json.sameUser === 'boolean') lookup.sameUser = json.sameUser;
  return { kind: 'ok', lookup };
}

// 照会 2: sub × 商品の保有(13.4)。消費 API で売った後まで残る権利(T-B)を確かめる。
// count が 1 以上なら持っている。403 grant_unavailable なら、物を渡さない(8.4)。
export async function fetchHoldings(sub: string, productId: string): Promise<HoldingsResult> {
  const res = await postPurchases('holdings', { sub, productId });
  if (res.kind === 'failed') return res;
  const json = res.json;
  if (
    typeof json.productId !== 'string' ||
    typeof json.count !== 'number' ||
    typeof json.capped !== 'boolean' ||
    (json.lastPurchasedAt !== null && typeof json.lastPurchasedAt !== 'string')
  ) {
    return unexpectedResponse(200);
  }
  return {
    kind: 'ok',
    holdings: {
      productId: json.productId,
      count: json.count,
      capped: json.capped,
      lastPurchasedAt: json.lastPurchasedAt,
    },
  };
}

// 照会は書き込みがない。500・503・通信の失敗は、同じ要求を送り直してよい(8.4)。この例は 1 回だけ送る。
async function postPurchases(
  path: 'lookup' | 'holdings',
  body: Record<string, string>,
): Promise<{ kind: 'json'; json: Record<string, unknown> } | ApiFailure> {
  // トークンの発行(A.1 の exchangeCode)と同じ client と secret(13.1)
  const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`, 'utf8').toString('base64');
  let res: Response;
  try {
    res = await fetch(`${NEXUS_BASE_URL}/api/wallet/${NEXUS_ENV}/purchases/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body), // 決まった項目だけ。ほかの項目を足すと 400(13.2)
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { kind: 'failed', status: 0, code: 'network_error', requestId: '' };
  }
  if (res.status !== 200) return readApiError(res); // 401 invalid_client・403 など(8.4)
  const json = await readJsonObject(res);
  if (json === null) return unexpectedResponse(res.status);
  return { kind: 'json', json };
}

// ---- A.4 確認画面へサーバーから送り、receipt を照会 1 で確かめる(12・13.3) ----
// サーバーのあるアプリ用。サーバーのないアプリは 12.5 を使う。売ってよいのは S-1・S-2 だけ(12.1)。
const CHECKOUT_ID = process.env.NEXUS_CHECKOUT_ID ?? ''; // <CHECKOUT_ID>(運営から受け取る登録の識別子)
const CHECKOUT_RETURN_URI = process.env.NEXUS_CHECKOUT_RETURN_URI ?? ''; // <RETURN_URI>(登録した戻り先の 1 つ)
const CHECKOUT_COOKIE_MAX_AGE_SEC = 3600; // 確認画面から戻るまでの目安(NEXUS の決まりではない)
const RETRIABLE_LOOKUP_STATUS = new Set([0, 500, 503]); // 0 は通信の失敗

export const PENDING_CHECKOUT_COOKIE = '__Host-nexus_pending_checkout'; // 確認画面へ送った state と商品

// 「買う」の POST を受けたら: 購入ごとに新しい state を作り(12.2)、Cookie に置いてから、確認画面へ 303 で送る。
// setCookie が null(Cookie に置けない)なら、確認画面へ送らない。
export function startServerCheckout(productId: string): { location: string; setCookie: string | null } {
  const state = randomBytes(32).toString('base64url'); // 43 文字の base64url
  const query = new URLSearchParams({
    checkout_id: CHECKOUT_ID,
    product_id: productId,
    return_uri: CHECKOUT_RETURN_URI,
    state,
  });
  return {
    location: `${NEXUS_BASE_URL}/oauth/${NEXUS_ENV}/checkout?${query}`,
    setCookie: sealCookie(PENDING_CHECKOUT_COOKIE, { state, productId }, CHECKOUT_COOKIE_MAX_AGE_SEC),
  };
}

export interface CheckoutReturn {
  state: string | null;
  result: string | null;
  receipt: string | null;
}

export type CheckoutConfirmResult =
  | { kind: 'deliver'; productId: string; receipt: string } // ここで 1 回だけ物を渡し、Cookie を消す
  | { kind: 'refunded'; productId: string; receipt: string } // 運営が全部を返金した取引。渡すかは子アプリが決める(13.3)
  | { kind: 'not_paid' } // cancelled・failed。物を渡さない。Cookie は残してよい(12.4 の 5)
  | { kind: 'rejected' } // state の不一致・見つからない・商品や利用者の違い。物を渡さない
  | { kind: 'retry_later'; status: number } // 照会の 500・503・通信の失敗。Cookie を残し、後で同じ戻りを確かめる
  | { kind: 'lookup_failed'; status: number; code: string }; // 照会の 400・401・403 など。物を渡さない。設定を確かめる(8.4)

// 戻り先のページ(ブラウザ)が fragment を読んで消し(12.4 の 1)、state・result・receipt を、
// 同じオリジンへの POST で送ってくる前提(下の JavaScript)。受ける経路では Origin を確かめる(5.1 の勧め)。
// sub は、このアプリの OAuth の利用者の sub(5.4)。添えると、別の利用者の receipt の使い回しを防げる(13.3)。
// sub を添えないときは、使い済みの receipt を子アプリの側で覚えて、2 回目は渡さない(13.3)。
export async function confirmCheckoutReturn(
  ret: CheckoutReturn,
  pendingCookieValue: string | undefined,
  sub?: string,
): Promise<CheckoutConfirmResult> {
  const pending = openCookie(PENDING_CHECKOUT_COOKIE, pendingCookieValue);
  if (!pending || ret.state === null || ret.state !== pending.state) return { kind: 'rejected' };
  if (ret.result !== 'paid' || !ret.receipt) return { kind: 'not_paid' };
  const looked = await lookupPurchase({ receipt: ret.receipt }, sub);
  if (looked.kind === 'failed') {
    if (RETRIABLE_LOOKUP_STATUS.has(looked.status)) return { kind: 'retry_later', status: looked.status };
    return { kind: 'lookup_failed', status: looked.status, code: looked.code };
  }
  const lookup = looked.lookup;
  if (!lookup.found || lookup.productId !== pending.productId) return { kind: 'rejected' };
  if (sub !== undefined && lookup.sameUser !== true) return { kind: 'rejected' };
  if (lookup.refund === 'full') return { kind: 'refunded', productId: lookup.productId, receipt: ret.receipt };
  return { kind: 'deliver', productId: lookup.productId, receipt: ret.receipt };
}

// ---- A.5 連携の管理へのリンクとログアウト(5.5・5.1) ----
// リンクは <a href="(この URL)" target="_blank" rel="noopener noreferrer"> で置く(5.5)。iframe には入れない。
export function buildConnectionsUrl(): string {
  const url = new URL(`${NEXUS_BASE_URL}/oauth/${NEXUS_ENV}/connections`);
  url.searchParams.set('client_id', CLIENT_ID); // 画面が読むのは client_id だけ(5.5)
  return url.toString();
}

// 子アプリのログアウト: このアプリの Cookie を全部消す(Set-Cookie ヘッダーの値の一覧)。NEXUS のログアウトではない(5.1)。
// 結果の分からない消費があるときは、消す前に、同じキーで確かめる(9.3)。共用の端末で、次の人のトークンで送られないように、残さない。
export function logoutSetCookies(): string[] {
  return [TOKEN_COOKIE, PENDING_AUTH_COOKIE, PENDING_SPEND_COOKIE, PENDING_CHECKOUT_COOKIE].map(clearCookie);
}

// ログアウトの後に出す案内(勧め。5.1)
export const LOGOUT_NOTICE =
  'このアプリからログアウトしました。NEXUS にはログインしたままです。共用の端末では、NEXUS でもログアウトしてください。';

// ログアウトの後の「NEXUS でログイン」には、戻りの印 nexus_show_consent=1 を付ける(勧め。3.1・5.1)。
// 同意が有効でも同意の画面が出て、ログイン中のアカウント名を利用者が見られる。
export function buildAuthorizeUrlAfterLogout(pending: PendingAuthorization, scope: string): string {
  const url = new URL(buildAuthorizeUrl(pending, scope));
  url.searchParams.set('nexus_show_consent', '1');
  return url.toString();
}
