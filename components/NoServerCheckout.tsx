'use client';

import Script from 'next/script';
import { useRef, useState } from 'react';

declare global {
  interface Window {
    startCheckout?: (productId: string) => void;
    readCheckoutReturn?: () => { kind: string } | null;
  }
}

const MESSAGES: Record<string, string> = {
  paid: '応援ありがとうございます。',
  repeat: 'この支払いは、もう受け取っています。',
  cancelled: '支払いはありませんでした。',
  failed: '支払えませんでした。',
};

// /no-server/checkout.js は、ビルドの前に templates/checkout-12-5.js(開発者ガイド 12.5 と同じ文字)から作る
export default function NoServerCheckout({ productId }: { productId: string }) {
  const done = useRef(false);
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [text, setText] = useState<string | null>(null);
  function onReady() {
    setReady(true);
    if (done.current || !window.readCheckoutReturn) return;
    done.current = true;
    const ret = window.readCheckoutReturn(); // ページを開いたときに 1 回だけ呼ぶ
    if (ret && MESSAGES[ret.kind]) setText(MESSAGES[ret.kind]); // ignored は何もしない
  }
  return (
    <>
      <Script src="/no-server/checkout.js" strategy="afterInteractive" onReady={onReady} onError={() => setMissing(true)} />
      {text ? <p className="result">{text}</p> : null}
      {missing || !productId ? (
        <p className="notice">サーバーなしの流れは未設定です(NO_SERVER_CHECKOUT_RETURN_URI・SAMPLE_CHECKOUT_PRODUCT_ID など)。</p>
      ) : (
        <button type="button" disabled={!ready} onClick={() => window.startCheckout?.(productId)}>
          応援する
        </button>
      )}
    </>
  );
}
