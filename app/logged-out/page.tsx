import { LOGOUT_NOTICE, buildConnectionsUrl } from '@/lib/nexus';
import LoginForm from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export default function LoggedOut() {
  return (
    <>
      <h1>ログアウトしました</h1>
      <p>{LOGOUT_NOTICE}</p>
      <p>
        <a href={buildConnectionsUrl()} target="_blank" rel="noopener noreferrer">
          NEXUS で連携を管理する
        </a>
      </p>
      {/* ログアウトの後のログインには、戻りの印を付ける(同意の画面で、ログイン中のアカウントを確かめられる) */}
      <LoginForm afterLogout />
    </>
  );
}
