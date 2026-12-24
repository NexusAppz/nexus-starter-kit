import { TOKEN_COOKIE, fetchIdentity, openTokenCookie } from '@/lib/nexus';
import { jsonResponse, readCookie } from '@/lib/app';

// 連携の状態だけを返す。sub は返さない(5.4)。アカウント名・残高も返さない(付録 A.0)
export async function GET(req: Request): Promise<Response> {
  const token = openTokenCookie(readCookie(req.headers.get('cookie'), TOKEN_COOKIE));
  if (!token) return jsonResponse({ connected: false });
  const identity = await fetchIdentity(token);
  if (identity.kind !== 'ok') return jsonResponse({ connected: false });
  return jsonResponse({ connected: true, anonymous: identity.anonymous });
}
