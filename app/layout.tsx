import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'nexus-starter-kit',
  description: 'NEXUS に子アプリをつなぐためのサンプル(Sandbox 用)',
  referrer: 'no-referrer',
};

const STYLE = `
body { font-family: system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.7; }
nav a { margin-right: 1rem; }
button { font-size: 1rem; padding: 0.4rem 1rem; cursor: pointer; }
.notice { border-left: 4px solid #c60; padding: 0.3rem 0.8rem; background: #fff6ec; }
.result { border-left: 4px solid #36a; padding: 0.3rem 0.8rem; background: #eef4ff; }
small { color: #555; }
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <style>{STYLE}</style>
        <header>
          <p>
            <strong>nexus-starter-kit</strong> <small>NEXUS の Sandbox 用のサンプル</small>
          </p>
          <nav>
            <a href="/">トップ</a>
            <a href="/spend">消費 API</a>
            <a href="/buy">確認画面(サーバーあり)</a>
            <a href="/no-server">確認画面(サーバーなし)</a>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
