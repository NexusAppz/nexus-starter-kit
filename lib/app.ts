// このサンプルのアプリ(ページと route)が共通で使うもの。NEXUS への通信はしない(通信は lib/nexus.ts)。
// lib/nexus.ts は開発者ガイドと同じ文字に保つため、つなぎのコードはここに置く。
import type { CheckoutConfirmResult, SpendResult } from './nexus';

type Env = Record<string, string | undefined>;

// ---- 商品(値は環境変数から読む) ----
// ta: その場で使い切る型(T-A。おみくじ)。tb: 後まで残る権利の型(T-B。機能の解放)。どちらも消費 API で売る。
export type SpendProductKey = 'ta' | 'tb';
export interface SpendProduct {
  key: SpendProductKey;
  id: string;
  price: number; // ボタンの近くに出す価格と、消費 API の expectedAmount の両方に使う(同じ所から取る。付録 A.0)
}

// 画面(ボタンの近く)に出す価格。準備の要求が expectedAmount に入れる値(spendIntent)と、同じ price から取る(付録 A.0)
export type SpendPrices = Record<SpendProductKey, number>;

export function spendPrices(products: Record<SpendProductKey, SpendProduct>): SpendPrices {
  return { ta: products.ta.price, tb: products.tb.price };
}

export function readSpendProducts(env: Env = process.env): Record<SpendProductKey, SpendProduct> | null {
  const ta = readSpendProduct('ta', env.SAMPLE_PRODUCT_TA_ID, env.SAMPLE_PRODUCT_TA_PRICE);
  const tb = readSpendProduct('tb', env.SAMPLE_PRODUCT_TB_ID, env.SAMPLE_PRODUCT_TB_PRICE);
  if (!ta || !tb || ta.id === tb.id) return null;
  return { ta, tb };
}

function readSpendProduct(key: SpendProductKey, id: string | undefined, price: string | undefined): SpendProduct | null {
  if (!id || !price || !/^[1-9][0-9]*$/.test(price)) return null;
  const n = Number(price);
  return Number.isSafeInteger(n) ? { key, id, price: n } : null;
}

export function productKeyOf(products: Record<SpendProductKey, SpendProduct>, productId: string): SpendProductKey | null {
  if (products.ta.id === productId) return 'ta';
  if (products.tb.id === productId) return 'tb';
  return null;
}

// ---- 確認画面の設定(送る前に、子アプリの側で形を確かめる。12.2) ----
// 問題がなければ null。返すのは、足りない・形の違う環境変数の名前だけ(値は返さない)。
export function checkoutConfigProblems(env: Env = process.env): string[] {
  const problems: string[] = [];
  if (!isHttpsBase(env.NEXUS_BASE_URL)) problems.push('NEXUS_BASE_URL');
  if (!env.NEXUS_CHECKOUT_ID) problems.push('NEXUS_CHECKOUT_ID');
  if (!isReturnUri(env.NEXUS_CHECKOUT_RETURN_URI)) problems.push('NEXUS_CHECKOUT_RETURN_URI');
  if (!env.SAMPLE_CHECKOUT_PRODUCT_ID) problems.push('SAMPLE_CHECKOUT_PRODUCT_ID');
  return problems;
}

// https から始まり、末尾の / が無い基底の URL
export function isHttpsBase(value: string | undefined): boolean {
  if (!value || value.endsWith('/')) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.search === '' && u.hash === '' && value === `${u.origin}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return false;
  }
}

// 登録した戻り先の形(https・? と # を含まない)
export function isReturnUri(value: string | undefined): boolean {
  if (!value || value.includes('?') || value.includes('#')) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// ---- Cookie と要求 ----
export function readCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

// 状態を変える経路(POST)で、Origin が自分のオリジンと同じかを確かめる(5.1 の勧め)
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return origin !== null && origin === new URL(req.url).origin;
}

// 結果の JSON。キャッシュさせない
export function jsonResponse(body: unknown, status = 200, setCookies: (string | null)[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  for (const c of setCookies) if (c) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
}

// 303 で移る(POST の後のリダイレクト)
export function seeOther(location: string, setCookies: (string | null)[] = []): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of setCookies) if (c) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}

// ---- 消費の購入の意図(7.1。準備の要求で Cookie に置く) ----
export const PENDING_SPEND_MAX_AGE_SEC = 3600; // 結果が分かるまで保持する目安(NEXUS の決まりではない)

export interface PendingSpend {
  productId: string;
  expectedAmount: number;
  idempotencyKey: string;
}

export function pendingSpendData(p: PendingSpend): Record<string, string> {
  return { productId: p.productId, expectedAmount: String(p.expectedAmount), idempotencyKey: p.idempotencyKey };
}

// 準備の要求で置く購入の意図。expectedAmount は、画面に出した価格(spendPrices)と同じ price から取る(付録 A.0)
export function spendIntent(product: SpendProduct, idempotencyKey: string): PendingSpend {
  return { productId: product.id, expectedAmount: product.price, idempotencyKey };
}

export function parsePendingSpend(data: Record<string, string> | null): PendingSpend | null {
  if (!data || !data.productId || !data.idempotencyKey || !/^[1-9][0-9]*$/.test(data.expectedAmount ?? '')) return null;
  return { productId: data.productId, expectedAmount: Number(data.expectedAmount), idempotencyKey: data.idempotencyKey };
}

// 消費の結果を、画面に返す形と、購入の意図の Cookie の扱いに分ける(7.3・9.3・9.4)。
// balanceAfter は画面に渡さない(付録 A.0)。
export type SpendOutcome =
  | { kind: 'delivered'; keepPending: false } // 物を渡す。意図は済み
  | { kind: 'retry'; keepPending: true } // 通信の失敗・500・503。同じキーで、後で確かめる(9.3)
  | { kind: 'relogin'; keepPending: true } // 401。authorize からやり直し、同じキーで送る(9.4)
  | { kind: 'failed'; code: string; keepPending: false }; // ほかの 4xx。このキーを捨てる(7.3)

export function spendOutcome(result: SpendResult): SpendOutcome {
  if (result.kind === 'ok') return { kind: 'delivered', keepPending: false };
  if (result.status === 0 || result.status === 500 || result.status === 503) return { kind: 'retry', keepPending: true };
  if (result.status === 401) return { kind: 'relogin', keepPending: true };
  return { kind: 'failed', code: result.code, keepPending: false };
}

// ---- 確認画面の戻り(A.4 の confirmCheckoutReturn の結果) ----
// このサンプルは、使い済みの receipt を記録しない。代わりに、
//   1. sub を添えて sameUser が true のときだけ渡す(別の利用者の receipt の使い回しを防ぐ。13.3)
//   2. 渡したら pending の Cookie を消す(同じ戻りの 2 回目は state が合わず、渡さない)
// 本物のアプリでは、使い済みの receipt を永続の置き場所に記録する。
export type CheckoutOutcome = {
  body: { kind: 'deliver' | 'refunded' | 'not_paid' | 'rejected' | 'retry_later' | 'lookup_failed' };
  clearPending: boolean;
};

export function checkoutOutcome(result: CheckoutConfirmResult): CheckoutOutcome {
  switch (result.kind) {
    case 'deliver':
      return { body: { kind: 'deliver' }, clearPending: true };
    case 'refunded':
      return { body: { kind: 'refunded' }, clearPending: true }; // 全部を返金した取引。このサンプルは渡さない
    default:
      return { body: { kind: result.kind }, clearPending: false };
  }
}

export function parseCheckoutReturnBody(body: unknown): { state: string | null; result: string | null; receipt: string | null } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  const pick = (v: unknown): string | null | undefined => (v === null ? null : typeof v === 'string' ? v : undefined);
  const state = pick(o.state);
  const result = pick(o.result);
  const receipt = pick(o.receipt);
  if (state === undefined || result === undefined || receipt === undefined) return null;
  return { state, result, receipt };
}

// ---- その場で使い切る物(T-A)の例: おみくじ ----
export const FORTUNES = ['大吉', '中吉', '小吉', '吉', '末吉'] as const;

export function pickFortune(random: () => number = Math.random): string {
  return FORTUNES[Math.min(FORTUNES.length - 1, Math.floor(random() * FORTUNES.length))];
}

// ---- 画面に出す知らせ(query の決まった印だけを読む。NEXUS から来た文字は出さない) ----
export const NOTICES: Record<string, string> = {
  login_rejected: 'ログインを確かめられませんでした。もう一度「NEXUS でログイン」を押してください。',
  login_cancelled: 'ログインを取りやめました。',
  login_retry: 'ログインを完了できませんでした。もう一度「NEXUS でログイン」を押してください。',
  login_config: 'ログインの設定に誤りがあります。運営から受け取った設定を確かめてください。',
  login_cookie: 'ログインの情報を保存できませんでした。',
  login_required: '先に「NEXUS でログイン」を押してください。',
  checkout_config: '確認画面の設定が足りません。環境変数を確かめてください。',
  checkout_cookie: '購入の情報を保存できませんでした。',
  bad_origin: '要求を受け付けられませんでした。ページを開き直してください。',
};

export function noticeOf(code: string | string[] | undefined): string | null {
  return typeof code === 'string' && Object.hasOwn(NOTICES, code) ? NOTICES[code] : null;
}
