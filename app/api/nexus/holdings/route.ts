import { TOKEN_COOKIE, fetchHoldings, fetchIdentity, openTokenCookie } from '@/lib/nexus';
import { jsonResponse, readCookie, readSpendProducts } from '@/lib/app';

// 後まで残る権利(T-B)を持っているかを、照会 2 で確かめる(13.4)。返すのは持っているかどうかだけ
export async function GET(req: Request): Promise<Response> {
  const products = readSpendProducts();
  const token = openTokenCookie(readCookie(req.headers.get('cookie'), TOKEN_COOKIE));
  if (!products || !token) return jsonResponse({ kind: 'unknown' });
  const identity = await fetchIdentity(token);
  if (identity.kind !== 'ok' || identity.anonymous) return jsonResponse({ kind: 'unknown' });
  const held = await fetchHoldings(identity.sub, products.tb.id);
  if (held.kind !== 'ok') return jsonResponse({ kind: 'unknown' }); // 403 grant_unavailable などは、渡さない側に倒す
  return jsonResponse({ kind: held.holdings.count >= 1 ? 'owned' : 'not_owned' });
}
