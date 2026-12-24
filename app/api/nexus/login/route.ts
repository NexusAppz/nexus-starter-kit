import {
  PENDING_AUTH_COOKIE,
  buildAuthorizeUrl,
  buildAuthorizeUrlAfterLogout,
  createPendingAuthorization,
  sealCookie,
} from '@/lib/nexus';
import { isSameOrigin, seeOther } from '@/lib/app';

const SCOPE = 'identity:read gold:spend';
const PENDING_AUTH_MAX_AGE_SEC = 600; // authorize から戻るまでの目安(NEXUS の決まりではない)

// 「NEXUS でログイン」(フォームの POST): state・code_verifier・期待する iss を Cookie に置いてから、authorize へ移る(3.1・3.2)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return seeOther('/?notice=bad_origin');
  const form = await req.formData();
  const afterLogout = form.get('after_logout') === '1';
  const pending = createPendingAuthorization();
  let setCookie: string | null;
  try {
    setCookie = sealCookie(PENDING_AUTH_COOKIE, { ...pending }, PENDING_AUTH_MAX_AGE_SEC);
  } catch {
    setCookie = null; // Cookie の秘密の設定の誤り
  }
  if (!setCookie) return seeOther('/?notice=login_cookie');
  // ログアウトの後は、戻りの印 nexus_show_consent=1 を付ける(5.1 の勧め)
  const location = afterLogout ? buildAuthorizeUrlAfterLogout(pending, SCOPE) : buildAuthorizeUrl(pending, SCOPE);
  return seeOther(location, [setCookie]);
}
