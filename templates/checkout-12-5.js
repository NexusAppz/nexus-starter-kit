const NEXUS_BASE = '<NEXUSの基底URL>'; // https から。末尾の / なし
const CHECKOUT_ID = '<CHECKOUT_ID>'; // 運営から受け取る登録の識別子
const RETURN_URI = '<RETURN_URI>'; // 登録した戻り先の 1 つ(query・fragment なし)
const KEY = 'nexus_checkout';

// 購入ごとに新しい state(32 バイトの乱数 → base64url の 43 文字)
function newCheckoutState() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 「買う」を押したとき: state を保存してから、同じタブで確認画面へ移る
function startCheckout(productId) {
  const state = newCheckoutState();
  sessionStorage.setItem(KEY, JSON.stringify({ state, productId, receipt: null }));
  const query = new URLSearchParams({
    checkout_id: CHECKOUT_ID,
    product_id: productId,
    return_uri: RETURN_URI,
    state,
  });
  location.assign(`${NEXUS_BASE}/oauth/sandbox/checkout?${query}`);
}

// 戻り先のページを開いたとき: fragment を読み、すぐに消してから照合する
function readCheckoutReturn() {
  if (location.hash.length <= 1) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const state = params.get('state');
  const result = params.get('result');
  const receipt = params.get('receipt');
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  if (!saved || state === null || state !== saved.state) return { kind: 'ignored' };
  if (result === 'paid' && receipt) {
    if (saved.receipt === receipt) return { kind: 'repeat' }; // 払い直しの戻り。物は渡さない
    if (saved.receipt !== null) return { kind: 'ignored' };
    saved.receipt = receipt;
    sessionStorage.setItem(KEY, JSON.stringify(saved));
    return { kind: 'paid', productId: saved.productId, receipt }; // ここで 1 回だけ物を渡す
  }
  if (result === 'cancelled') return { kind: 'cancelled' };
  return { kind: 'failed' };
}
