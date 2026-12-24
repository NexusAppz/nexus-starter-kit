import NoServerCheckout from '@/components/NoServerCheckout';

export const dynamic = 'force-dynamic';

// サーバーを持たないアプリの確認画面の流れ(開発者ガイド 12.5)の例。
// このページの URL を、確認画面の戻り先(NO_SERVER_CHECKOUT_RETURN_URI)として登録する。
export default function NoServerPage() {
  const productId = process.env.SAMPLE_CHECKOUT_PRODUCT_ID ?? '';
  return (
    <>
      <h1>確認画面で応援する(サーバーなし)</h1>
      <p>
        <small>
          静的なページだけのアプリの例です。結果は、このタブの保存(sessionStorage)で照合します。
          受け取った結果は利用者が書き換えられるため、売ってよいのは応援・投げ銭と、遊びの演出だけです。
          ログインは要りません(払うときに、NEXUS の画面でログインします)。
        </small>
      </p>
      <NoServerCheckout productId={productId} />
    </>
  );
}
