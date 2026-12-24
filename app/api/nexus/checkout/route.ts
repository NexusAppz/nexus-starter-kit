import { TOKEN_COOKIE, openTokenCookie, startServerCheckout } from '@/lib/nexus';
import { checkoutConfigProblems, isSameOrigin, readCookie, seeOther } from '@/lib/app';

// 「応援する」(フォームの POST): 購入ごとに新しい state を Cookie に置いてから、確認画面へ 303 で送る(A.4・12.2)
// 戻りで sub を添えて照会するため、先に NEXUS でログインしていることを求める(13.3)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return seeOther('/buy?notice=bad_origin');
  if (!openTokenCookie(readCookie(req.headers.get('cookie'), TOKEN_COOKIE))) return seeOther('/buy?notice=login_required');
  if (checkoutConfigProblems().length > 0) return seeOther('/buy?notice=checkout_config');
  let started: { location: string; setCookie: string | null };
  try {
    started = startServerCheckout(process.env.SAMPLE_CHECKOUT_PRODUCT_ID ?? '');
  } catch {
    return seeOther('/buy?notice=checkout_cookie');
  }
  if (!started.setCookie) return seeOther('/buy?notice=checkout_cookie'); // Cookie に置けなければ送らない
  return seeOther(started.location, [started.setCookie]);
}
