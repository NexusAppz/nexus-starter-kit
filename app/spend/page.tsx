import { cookies } from 'next/headers';
import { PENDING_SPEND_COOKIE, TOKEN_COOKIE, openCookie, openTokenCookie } from '@/lib/nexus';
import { parsePendingSpend, productKeyOf, readSpendProducts, spendPrices } from '@/lib/app';
import LoginForm from '@/components/LoginForm';
import SpendPanel from '@/components/SpendPanel';

export default async function SpendPage() {
  const jar = await cookies();
  const loggedIn = openTokenCookie(jar.get(TOKEN_COOKIE)?.value) !== null;
  const products = readSpendProducts();
  const pending = parsePendingSpend(openCookie(PENDING_SPEND_COOKIE, jar.get(PENDING_SPEND_COOKIE)?.value));
  const pendingProduct = products && pending ? productKeyOf(products, pending.productId) : null;
  return (
    <>
      <h1>消費 API で買う</h1>
      <p>
        <small>
          消費 API では、NEXUS の確認画面は出ません。ボタンを押すと、すぐに支払います。ボタンの近くの価格は、このアプリのサーバーの設定から出し、同じ値を NEXUS に送ります。NEXUS の商品カタログの価格と違うときは、払われません。
          消費できるのは、Sandbox の許可リストで有効な人だけです。
        </small>
      </p>
      {!products ? (
        <p className="notice">商品の環境変数(SAMPLE_PRODUCT_TA_*・SAMPLE_PRODUCT_TB_*)が足りません。</p>
      ) : !loggedIn ? (
        <>
          <p className="notice">先に NEXUS でログインしてください。</p>
          <LoginForm />
        </>
      ) : (
        <SpendPanel hasPending={pending !== null} pendingProduct={pendingProduct} prices={spendPrices(products)} />
      )}
    </>
  );
}
