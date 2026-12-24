import { cookies } from 'next/headers';
import { TOKEN_COOKIE, buildConnectionsUrl, openTokenCookie } from '@/lib/nexus';
import ConnectionStatus from '@/components/ConnectionStatus';
import LoginForm from '@/components/LoginForm';
import Notice from '@/components/Notice';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { notice } = await searchParams;
  const loggedIn = openTokenCookie((await cookies()).get(TOKEN_COOKIE)?.value) !== null;
  return (
    <>
      <h1>NEXUS の Sandbox につなぐサンプル</h1>
      <Notice code={notice} />
      {loggedIn ? (
        <>
          <ConnectionStatus />
          <ul>
            <li>
              <a href="/spend">消費 API で買う</a>(おみくじ・機能の解放)
            </li>
            <li>
              <a href="/buy">確認画面で応援する</a>(サーバーで受け取りを確かめる)
            </li>
            <li>
              <a href={buildConnectionsUrl()} target="_blank" rel="noopener noreferrer">
                NEXUS で連携を管理する
              </a>
            </li>
          </ul>
          <form method="post" action="/api/nexus/logout">
            <button type="submit">このアプリからログアウト</button>
          </form>
        </>
      ) : (
        <>
          <p>NEXUS のアカウントで、このアプリと連携します。</p>
          <LoginForm />
          <p>
            <small>
              ログインしなくても、<a href="/no-server">サーバーを持たないアプリの確認画面の例</a>は試せます。
            </small>
          </p>
        </>
      )}
    </>
  );
}
