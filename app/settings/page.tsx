import Link from "next/link";
import { createClient } from "@/lib/supabase-server";
import { deleteToken } from "./actions";
import { TagSorter } from "./tag-sorter";
import { TokenForm } from "./token-form";

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: tokens } = await supabase
    .from("api_tokens")
    .select("id, created_at")
    .order("created_at", { ascending: false });
  const { data: tags } = await supabase
    .from("tags")
    .select("id, name, link_tags(links(deleted_at))")
    .order("position", { ascending: true, nullsFirst: false })
    .order("id");
  // 各タグが付いている（削除されていない）リンクの数
  const tagList = (tags ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    count: (t.link_tags ?? []).filter((lt) => {
      const l = Array.isArray(lt.links) ? lt.links[0] : lt.links;
      return l && !l.deleted_at;
    }).length,
  }));

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">設定</h1>
          <Link href="/" className="text-sm text-gray-600 hover:underline">
            一覧に戻る
          </Link>
        </div>

        <section className="bg-white border border-gray-200 rounded-xl p-4 mb-6">
          <h2 className="font-medium mb-1">タグの並び順</h2>
          <p className="text-sm text-gray-500 mb-4">
            タグをドラッグして並べ替えると、すぐ保存されます（スマホは長押しでつかめます）。タグを押すと選択でき、複数まとめて先頭・末尾・好きな位置へ動かせます。新しいタグは一番後ろに入ります。
          </p>
          {tagList.length === 0 ? (
            <p className="text-sm text-gray-500">まだタグがありません。</p>
          ) : (
            <TagSorter initial={tagList} />
          )}
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-4">
          <h2 className="font-medium mb-1">Chrome 拡張機能のトークン</h2>
          <p className="text-sm text-gray-500 mb-4">
            拡張機能から Linkbox に保存するための合言葉です。
          </p>

          <TokenForm />

          <ul className="mt-6 space-y-2">
            {(tokens ?? []).map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between text-sm border-t border-gray-100 pt-2"
              >
                <span>
                  発行日時：
                  {new Date(t.created_at).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                  })}
                </span>
                <form action={deleteToken}>
                  <input type="hidden" name="id" value={t.id} />
                  <button type="submit" className="text-red-600 hover:underline">
                    削除
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
