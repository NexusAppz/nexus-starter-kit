import { PENDING_SPEND_COOKIE, TOKEN_COOKIE, clearCookie, openCookie, openTokenCookie, spendWithRetry } from '@/lib/nexus';
import {
  isSameOrigin,
  jsonResponse,
  parsePendingSpend,
  pickFortune,
  productKeyOf,
  readCookie,
  readSpendProducts,
  spendOutcome,
} from '@/lib/app';

// 消費を送る要求: 準備の要求で置いた Cookie のキーを使う。ここで新しいキーは作らない(7.1)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return jsonResponse({ kind: 'bad_origin' }, 403);
  const cookieHeader = req.headers.get('cookie');
  const token = openTokenCookie(readCookie(cookieHeader, TOKEN_COOKIE));
  if (!token) return jsonResponse({ kind: 'relogin' }, 401); // 購入の意図の Cookie は残す(9.4)
  const pending = parsePendingSpend(openCookie(PENDING_SPEND_COOKIE, readCookie(cookieHeader, PENDING_SPEND_COOKIE)));
  if (!pending) return jsonResponse({ kind: 'no_pending' }, 409); // 準備の Cookie がなければ送らない
  const products = readSpendProducts();
  const productKey = products ? productKeyOf(products, pending.productId) : null;
  const result = await spendWithRetry(token, pending);
  const outcome = spendOutcome(result);
  // 問い合わせの手がかり(txId・requestId)だけをログに残す。トークン・sub・残高は出さない(6.3)
  if (result.kind === 'ok') console.log(`spend ok txId=${result.txId}`);
  else console.log(`spend failed status=${result.status} code=${result.code} requestId=${result.requestId}`);
  const setCookies = outcome.keepPending ? [] : [clearCookie(PENDING_SPEND_COOKIE)];
  if (outcome.kind === 'delivered') {
    // T-A はここで 1 回だけ渡して終わる。T-B は照会 2 で、持っているかを後から確かめる
    const gift = productKey === 'ta' ? { fortune: pickFortune() } : {};
    return jsonResponse({ kind: 'delivered', product: productKey, ...gift }, 200, setCookies);
  }
  if (outcome.kind === 'failed') return jsonResponse({ kind: 'failed', code: outcome.code }, 200, setCookies);
  return jsonResponse({ kind: outcome.kind }, 200, setCookies);
}
