import { logoutSetCookies } from '@/lib/nexus';
import { isSameOrigin, seeOther } from '@/lib/app';

// 子アプリのログアウト: このアプリの Cookie を全部消す。NEXUS のログアウトではない(5.1)
export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req)) return seeOther('/?notice=bad_origin');
  return seeOther('/logged-out', logoutSetCookies());
}
