import Link from "next/link";
import { createClient } from "@/lib/supabase-server";
import { deleteToken, createFolder, renameFolder, deleteFolder, moveFolder } from "./actions";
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
    .select("id, name, folder_id, link_tags(links(deleted_at))")
    .order("position", { ascending: true, nullsFirst: false })
    .order("id");
  const { data: folderRows } = await supabase
    .from("tag_folders")
    .select("id, name")
    .order("position", { ascending: true, nullsFirst: false })
    .order("id");
  const folders = folderRows ?? [];
  const folderIds = new Set(folders.map((f) => f.id));

  // 各タグが付いている（削除されていない）リンクの数
  const tagList = (tags ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    folderId: t.folder_id !== null && folderIds.has(t.folder_id) ? t.folder_id : null,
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
          <h2 className="font-medium mb-1">タグのフォルダ</h2>
          <p className="text-sm text-gray-500 mb-4">
            一覧ページで、タグをフォルダごとに開け閉めできるようになります。フォルダを消しても中のタグは消えません。
          </p>
          <form action={createFolder} className="flex gap-2 mb-4">
            <input
              name="name"
              required
              placeholder="新しいフォルダ名（例：体）"
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm flex-1"
            />
            <button type="submit" className="bg-gray-900 text-white rounded-lg px-4 py-2 text-sm hover:bg-gray-700">
              作成
            </button>
          </form>
          {folders.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {folders.map((f, i) => (
                <li key={f.id} className="flex items-center gap-2 py-2 text-sm">
                  <form action={renameFolder} className="flex flex-1 gap-2">
                    <input type="hidden" name="id" value={f.id} />
                    <input
                      name="name"
                      defaultValue={f.name}
                      required
                      aria-label="フォルダ名"
                      className="border border-gray-200 rounded-lg px-2 py-1 flex-1 min-w-0"
                    />
                    <button type="submit" className="text-gray-600 hover:underline shrink-0">
                      名前を保存
                    </button>
                  </form>
                  <form action={moveFolder}>
                    <input type="hidden" name="id" value={f.id} />
                    <input type="hidden" name="dir" value="-1" />
                    <button type="submit" disabled={i === 0} aria-label={`${f.name} を上へ`} className="w-7 h-7 rounded-lg border border-gray-300 hover:bg-gray-100 disabled:opacity-30">
                      ↑
                    </button>
                  </form>
                  <form action={moveFolder}>
                    <input type="hidden" name="id" value={f.id} />
                    <input type="hidden" name="dir" value="1" />
                    <button type="submit" disabled={i === folders.length - 1} aria-label={`${f.name} を下へ`} className="w-7 h-7 rounded-lg border border-gray-300 hover:bg-gray-100 disabled:opacity-30">
                      ↓
                    </button>
                  </form>
                  <form action={deleteFolder}>
                    <input type="hidden" name="id" value={f.id} />
                    <button type="submit" className="text-red-600 hover:underline">
                      削除
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-4 mb-6">
          <h2 className="font-medium mb-1">タグの並び順</h2>
          <p className="text-sm text-gray-500 mb-4">
            タグをドラッグして並べ替えると、すぐ保存されます（スマホは長押しでつかめます）。タグを押すと選択でき、複数まとめてフォルダへ入れたり、先頭・末尾・好きな位置へ動かしたりできます。新しいタグは「フォルダなし」の一番後ろに入ります。
          </p>
          {tagList.length === 0 ? (
            <p className="text-sm text-gray-500">まだタグがありません。</p>
          ) : (
            <TagSorter key={folders.map((f) => f.id).join(",")} initial={tagList} folders={folders} />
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
