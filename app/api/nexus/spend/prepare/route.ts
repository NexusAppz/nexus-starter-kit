import { PENDING_SPEND_COOKIE, TOKEN_COOKIE, newIdempotencyKey, openCookie, openTokenCookie, sealCookie } from '@/lib/nexus';
import {
  PENDING_SPEND_MAX_AGE_SEC,
  isSameOrigin,
  jsonResponse,
  parsePendingSpend,
  pendingSpendData,
  readCookie,
  readSpendProducts,
} from '@/lib/app';

// 準備の要求: 購入の意図と新しいキーを Cookie に置く。消費はまだ送らない(7.1 の 2 段)
// 結果の分からない意図が残っていれば、新しいキーを作らない(作ると二重の消費になりうる)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return jsonResponse({ kind: 'bad_origin' }, 403);
  const cookieHeader = req.headers.get('cookie');
  if (!openTokenCookie(readCookie(cookieHeader, TOKEN_COOKIE))) return jsonResponse({ kind: 'login_required' }, 401);
  const products = readSpendProducts();
  if (!products) return jsonResponse({ kind: 'config' }, 500);
  const existing = parsePendingSpend(openCookie(PENDING_SPEND_COOKIE, readCookie(cookieHeader, PENDING_SPEND_COOKIE)));
  if (existing) return jsonResponse({ kind: 'pending_exists' });
  const body = (await req.json().catch(() => null)) as { product?: unknown } | null;
  const product = body?.product === 'ta' || body?.product === 'tb' ? products[body.product] : null;
  if (!product) return jsonResponse({ kind: 'bad_request' }, 400);
  let setCookie: string | null;
  try {
    setCookie = sealCookie(
      PENDING_SPEND_COOKIE,
      pendingSpendData({ productId: product.id, expectedAmount: product.price, idempotencyKey: newIdempotencyKey() }),
      PENDING_SPEND_MAX_AGE_SEC,
    );
  } catch {
    setCookie = null;
  }
  if (!setCookie) return jsonResponse({ kind: 'cookie' }, 500);
  return jsonResponse({ kind: 'prepared' }, 200, [setCookie]);
}
