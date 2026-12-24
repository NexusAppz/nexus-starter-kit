import {
  PENDING_AUTH_COOKIE,
  checkCallback,
  clearCookie,
  exchangeCode,
  openCookie,
  sealTokenCookie,
  type PendingAuthorization,
} from '@/lib/nexus';
import { readCookie, seeOther } from '@/lib/app';

// authorize からの戻り: state・iss を照合してから、認可コードをトークンに換える(3.3・4)
export async function GET(req: Request): Promise<Response> {
  const query = new URL(req.url).searchParams;
  const data = openCookie(PENDING_AUTH_COOKIE, readCookie(req.headers.get('cookie'), PENDING_AUTH_COOKIE));
  const pending: PendingAuthorization | null =
    data && data.state && data.codeVerifier && data.expectedIss
      ? { state: data.state, codeVerifier: data.codeVerifier, expectedIss: data.expectedIss }
      : null;
  const clearPending = clearCookie(PENDING_AUTH_COOKIE); // pending は 1 回だけ使う
  const checked = checkCallback(query, pending);
  if (checked.kind === 'rejected') return seeOther('/?notice=login_rejected', [clearPending]);
  if (checked.kind === 'error') {
    // NEXUS から来た文字は画面に出さず、決まった印に置き換える
    return seeOther(checked.error === 'access_denied' ? '/?notice=login_cancelled' : '/?notice=login_retry', [clearPending]);
  }
  let token;
  try {
    token = await exchangeCode(checked.code, pending!.codeVerifier);
  } catch {
    return seeOther('/?notice=login_retry', [clearPending]); // 時間切れ・通信の失敗。同じ認可コードは送り直さない(4.3)
  }
  if (token.kind === 'restart_authorize') return seeOther('/?notice=login_retry', [clearPending]);
  if (token.kind === 'fix_request') return seeOther('/?notice=login_config', [clearPending]);
  let tokenCookie: string | null;
  try {
    tokenCookie = sealTokenCookie(token.accessToken, token.expiresIn);
  } catch {
    tokenCookie = null;
  }
  if (!tokenCookie) return seeOther('/?notice=login_cookie', [clearPending]); // 4096 バイトを超えたら置かない(5.1)
  return seeOther('/', [clearPending, tokenCookie]);
}
