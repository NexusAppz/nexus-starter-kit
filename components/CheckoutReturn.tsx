'use client';

import Script from 'next/script';
import { useRef, useState } from 'react';

declare global {
  interface Window {
    sendCheckoutReturn?: () => Promise<{ kind?: string } | null>;
  }
}

const MESSAGES: Record<string, string> = {
  deliver: '応援ありがとうございます。受け取りました。',
  refunded: 'この支払いは返金されています。',
  not_paid: '支払いはありませんでした。',
  rejected: 'この戻りは受け取れませんでした。',
  retry_later: 'いま受け取りを確かめられませんでした。支払いが済んだかは、NEXUS のゴールドの明細で確かめられます。',
  lookup_failed: '受け取りを確かめられませんでした。設定を確かめてください。',
  login_required: '受け取りを確かめるには、NEXUS でログインしている必要があります。',
};

// 戻り先のページ: public/nexus-checkout-return.js(開発者ガイドの付録 A.4 と同じ文字)を読み、
// fragment を消してから、同じオリジンのサーバーへ送る。結果の印だけを出す
export default function CheckoutReturn() {
  const done = useRef(false);
  const [text, setText] = useState<string | null>(null);
  async function onLoad() {
    if (done.current || !window.sendCheckoutReturn) return;
    done.current = true;
    try {
      const body = await window.sendCheckoutReturn();
      if (body) setText(MESSAGES[body.kind ?? ''] ?? MESSAGES.rejected);
    } catch {
      setText(MESSAGES.retry_later);
    }
  }
  return (
    <>
      <Script src="/nexus-checkout-return.js" strategy="afterInteractive" onReady={() => void onLoad()} />
      {text ? <p className="result">{text}</p> : null}
    </>
  );
}
