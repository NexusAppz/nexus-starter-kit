// 戻り先のページ(ブラウザ): fragment を読んだら、すぐに消してから、同じオリジンのサーバーへ送る(12.4 の 1)
// '/api/nexus/checkout-return' は、子アプリが自分で決める経路の例。照合と物の受け渡しは、サーバーの confirmCheckoutReturn で行う。
async function sendCheckoutReturn() {
  if (location.hash.length <= 1) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const res = await fetch('/api/nexus/checkout-return', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      state: params.get('state'),
      result: params.get('result'),
      receipt: params.get('receipt'),
    }),
  });
  return res.ok ? res.json() : null; // 画面には、受け取った結果(渡した・払っていない など)だけを出す
}
