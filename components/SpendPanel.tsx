'use client';

import { useEffect, useState } from 'react';
import type { SpendPrices } from '@/lib/app';

type Product = 'ta' | 'tb';
const NAMES: Record<Product, string> = { ta: 'おみくじを引く', tb: '機能を解放する' };

// 2 段で送る(7.1): 準備の要求で意図とキーを Cookie に置き、別の要求で消費を送る。
// 結果の分からない意図が残っていれば、新しく買わずに、同じキーで結果を確かめる(9.3)。
// ボタンの近くに価格を出す。出す価格は、準備の要求が expectedAmount に入れる値と同じ所から来る(付録 A.0)。
// 残高は出さない(付録 A.0)。
export default function SpendPanel({
  hasPending,
  pendingProduct,
  prices,
}: {
  hasPending: boolean;
  pendingProduct: Product | null;
  prices: SpendPrices;
}) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(hasPending);
  const [message, setMessage] = useState<string | null>(
    hasPending ? `結果の分からない購入(${pendingProduct ? NAMES[pendingProduct] : '前の購入'})があります。「結果を確かめる」を押してください。` : null,
  );
  const [owned, setOwned] = useState<string | null>(null);

  async function refreshHoldings() {
    try {
      const res = await fetch('/api/nexus/holdings', { cache: 'no-store' });
      const body = (await res.json()) as { kind?: string };
      setOwned(body.kind === 'owned' ? '解放済みです。' : body.kind === 'not_owned' ? 'まだ解放していません。' : '確かめられませんでした。');
    } catch {
      setOwned('確かめられませんでした。');
    }
  }

  useEffect(() => {
    void refreshHoldings();
  }, []);

  async function send() {
    let res: Response;
    try {
      res = await fetch('/api/nexus/spend', { method: 'POST' });
    } catch {
      setPending(true);
      setMessage('結果が分かりません。「結果を確かめる」を押してください。同じ購入として確かめます。');
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { kind?: string; product?: Product | null; fortune?: string; code?: string };
    switch (body.kind) {
      case 'delivered':
        setPending(false);
        setMessage(body.product === 'ta' ? `おみくじの結果: ${body.fortune ?? ''}` : '機能を解放しました。');
        if (body.product === 'tb') void refreshHoldings();
        return;
      case 'retry':
        setPending(true);
        setMessage('いま NEXUS につながりません。少し待ってから「結果を確かめる」を押してください。');
        return;
      case 'relogin':
        setPending(true);
        setMessage('ログインの期限が切れました。ログインし直してから、「結果を確かめる」を押してください。');
        return;
      case 'no_pending':
        setPending(false);
        setMessage('確かめる購入がありません。');
        return;
      case 'failed':
        setPending(false);
        // 出した価格が NEXUS の商品カタログの価格と違った(422。払われていない。8.2)
        setMessage(body.code === 'price_mismatch' ? '価格が変わりました。ページを読み直してください。' : `購入できませんでした(${body.code || 'エラー'})。`);
        return;
      default:
        setMessage('購入できませんでした。');
    }
  }

  async function buy(product: Product) {
    setBusy(true);
    try {
      const res = await fetch('/api/nexus/spend/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product }),
      });
      const body = (await res.json().catch(() => ({}))) as { kind?: string };
      if (body.kind === 'pending_exists') {
        setPending(true);
        setMessage('前の購入の結果が分かっていません。先に「結果を確かめる」を押してください。');
        return;
      }
      if (body.kind !== 'prepared') {
        setMessage(body.kind === 'login_required' ? '先に NEXUS でログインしてください。' : '購入の準備ができませんでした。');
        return;
      }
      await send();
    } catch {
      setMessage('購入の準備ができませんでした。');
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    try {
      await send();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {message ? <p className="result">{message}</p> : null}
      {pending ? (
        <p>
          <button type="button" disabled={busy} onClick={check}>
            結果を確かめる
          </button>
        </p>
      ) : (
        <>
          <p>
            <button type="button" disabled={busy} onClick={() => buy('ta')}>
              {NAMES.ta}
            </button>{' '}
            価格: {prices.ta} G
          </p>
          <p>
            <button type="button" disabled={busy} onClick={() => buy('tb')}>
              {NAMES.tb}
            </button>{' '}
            価格: {prices.tb} G
          </p>
        </>
      )}
      <p>
        <small>おみくじは、その場で使い切る物(T-A)の例です。機能の解放は、後まで残る権利(T-B)の例で、取引の照会(照会 2)で確かめます。</small>
      </p>
      <p>機能の解放: {owned ?? '確かめています…'}</p>
    </>
  );
}
