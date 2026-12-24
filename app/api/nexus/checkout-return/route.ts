import {
  PENDING_CHECKOUT_COOKIE,
  TOKEN_COOKIE,
  clearCookie,
  confirmCheckoutReturn,
  fetchIdentity,
  openTokenCookie,
} from '@/lib/nexus';
import { checkoutOutcome, isSameOrigin, jsonResponse, parseCheckoutReturnBody, readCookie } from '@/lib/app';

// 戻り先のページ(public/nexus-checkout-return.js)が送ってくる state・result・receipt を確かめる(A.4・13.3)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return jsonResponse({ kind: 'rejected' }, 403);
  const ret = parseCheckoutReturnBody(await req.json().catch(() => null));
  if (!ret) return jsonResponse({ kind: 'rejected' }, 400);
  const cookieHeader = req.headers.get('cookie');
  // このサンプルは使い済みの receipt を記録しないため、sub を添えて sameUser を必ず確かめる
  const token = openTokenCookie(readCookie(cookieHeader, TOKEN_COOKIE));
  if (!token) return jsonResponse({ kind: 'login_required' });
  const identity = await fetchIdentity(token);
  if (identity.kind !== 'ok' || identity.anonymous) return jsonResponse({ kind: 'login_required' });
  const result = await confirmCheckoutReturn(ret, readCookie(cookieHeader, PENDING_CHECKOUT_COOKIE), identity.sub);
  const outcome = checkoutOutcome(result);
  if (outcome.body.kind === 'deliver' || outcome.body.kind === 'refunded') console.log(`checkout ${outcome.body.kind} receipt=${ret.receipt}`);
  return jsonResponse(outcome.body, 200, outcome.clearPending ? [clearCookie(PENDING_CHECKOUT_COOKIE)] : []);
}
