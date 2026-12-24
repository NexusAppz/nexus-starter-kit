import { noticeOf } from '@/lib/app';

// query の決まった印だけを、決まった文に置き換えて出す
export default function Notice({ code }: { code: string | string[] | undefined }) {
  const text = noticeOf(code);
  return text ? <p className="notice">{text}</p> : null;
}
