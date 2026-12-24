'use client';

import { useEffect, useState } from 'react';

// 「連携中」の表示。iframe の中では出さない(ログインの状態が分からないため。付録 A.0)
// アカウント名・残高は出さない(付録 A.0)
export default function ConnectionStatus() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (window.self !== window.top) return;
    let alive = true;
    fetch('/api/nexus/identity', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { connected?: boolean } | null) => {
        if (alive) setText(body?.connected ? 'NEXUS と連携中です。' : '連携を確かめられませんでした。もう一度ログインしてください。');
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return text ? <p>{text}</p> : null;
}
