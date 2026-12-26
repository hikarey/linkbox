import Link from "next/link";
import { createClient } from "@/lib/supabase-server";
import { addLink, deleteLink, restoreLink } from "./actions";
import { logout } from "./login/actions";
import { TagInput } from "./tag-input";

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[]; deleted?: string; exists?: string; tagged?: string }>;
}) {
  const { tag, deleted, exists, tagged } = await searchParams;
  const supabase = await createClient();

  // 選ばれているタグを、必ず配列の形にそろえる
  const selected = tag === undefined ? [] : Array.isArray(tag) ? tag : [tag];

  // タグを押したときの行き先（押したタグを追加 or 外す）
  function toggleHref(name: string) {
    const next = selected.includes(name)
      ? selected.filter((n) => n !== name)
      : [...selected, name];
    if (next.length === 0) return "/";
    const params = new URLSearchParams();
    next.forEach((n) => params.append("tag", n));
    return `/?${params.toString()}`;
  }

  // タグは設定ページで決めた並び順（決めていないものは作った順で後ろ）
  const [{ data: allTags }, { data: folderRows }] = await Promise.all([
    supabase
      .from("tags")
      .select("name, folder_id")
      .order("position", { ascending: true, nullsFirst: false })
      .order("id"),
    supabase
      .from("tag_folders")
      .select("id, name")
      .order("position", { ascending: true, nullsFirst: false })
      .order("id"),
  ]);
  const folders = folderRows ?? [];
  const folderIds = new Set(folders.map((f) => f.id));
  const tagsInFolder = (folderId: number | null) =>
    (allTags ?? []).filter((t) =>
      folderId === null
        ? t.folder_id === null || !folderIds.has(t.folder_id)
        : t.folder_id === folderId
    );
  const tagOrder = new Map((allTags ?? []).map((t, i) => [t.name, i]));
  const byTagOrder = (a: { name: string }, b: { name: string }) =>
    (tagOrder.get(a.name) ?? 0) - (tagOrder.get(b.name) ?? 0);

  let query = supabase
    .from("links")
    .select("id, title, url, tags(name)")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (selected.length > 0) {
    // 1. 選んだタグ名から id を調べる
    const { data: tagRows } = await supabase
      .from("tags")
      .select("id")
      .in("name", selected);
    const tagIds = (tagRows ?? []).map((t) => t.id);

    // 2. それらのタグが付いている行を集める
    const { data: rows } = await supabase
      .from("link_tags")
      .select("link_id")
      .in("tag_id", tagIds);

    // 3. リンクごとに、当てはまったタグの数を数える
    const count = new Map<number, number>();
    for (const r of rows ?? []) {
      count.set(r.link_id, (count.get(r.link_id) ?? 0) + 1);
    }

    // 4. 選んだタグを全部持っているリンクだけ残す
    const ids = [...count]
      .filter(([, c]) => c === selected.length)
      .map(([id]) => id);

    query = query.in("id", ids);
  }

  const { data: links, error } = await query;

  if (error) {
    return <p className="p-8 text-red-600">エラー: {error.message}</p>;
  }

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6"><h1 className="text-2xl font-bold">Linkbox</h1><div className="flex items-center gap-4"><Link href="/settings" className="text-sm text-gray-600 hover:underline">設定</Link><form action={logout}><button className="text-sm text-gray-600 hover:underline">ログアウト</button></form></div></div>

        {exists && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 mb-6 flex items-center justify-between gap-4">
            <span className="text-sm">{tagged ? "登録済みのリンクだったので、入力したタグを追加しました" : "このURLはすでに登録されています"}</span>
            <Link href={`/edit/${exists}`} className="text-sm font-medium underline shrink-0">
              編集する
            </Link>
          </div>
        )}

        {deleted && (
          <div className="bg-gray-900 text-white rounded-xl px-4 py-3 mb-6 flex items-center justify-between">
            <span className="text-sm">削除しました</span>
            <form action={restoreLink}>
              <input type="hidden" name="id" value={deleted} />
              <button type="submit" className="text-sm font-medium underline">
                元に戻す
              </button>
            </form>
          </div>
        )}

        <form
          action={addLink}
          className="bg-white border border-gray-200 rounded-xl p-4 mb-6 grid gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-start"
        >
          <input
            name="url"
            type="url"
            required
            placeholder="https://..."
            className="border border-gray-300 rounded-lg px-3 py-2"
          />
          <input
            name="title"
            placeholder="名前"
            className="border border-gray-300 rounded-lg px-3 py-2"
          />
          <button
            type="submit"
            className="bg-gray-900 text-white rounded-lg px-4 py-2 hover:bg-gray-700 order-last sm:order-none sm:row-span-2 sm:self-stretch sm:max-h-[42px]"
          >
            追加
          </button>
          <div className="sm:col-span-2 sm:col-start-1">
            <TagInput
              options={(allTags ?? []).map((t) => ({ name: t.name, folderId: t.folder_id }))}
              folders={folders}
            />
          </div>
        </form>

        {(() => {
          const chip = (name: string) => (
            <Link
              key={name}
              href={toggleHref(name)}
              className={`text-sm rounded-full px-3 py-1 border ${
                selected.includes(name)
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white border-gray-300 hover:bg-gray-100"
              }`}
            >
              {name}
            </Link>
          );
          const loose = tagsInFolder(null);
          return (
            <div className="mb-4 space-y-2">
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/"
                  className={`text-sm rounded-full px-3 py-1 border ${
                    selected.length === 0
                      ? "bg-gray-900 text-white border-gray-900"
                      : "bg-white border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  すべて
                </Link>
                {/* フォルダの中で選んでいるタグは、閉じていても見えるようにここにも出す */}
                {folders.length > 0 &&
                  selected
                    .filter((n) => !loose.some((t) => t.name === n))
                    .map((n) => chip(n))}
              </div>
              {folders.map((f) => {
                const inside = tagsInFolder(f.id);
                if (inside.length === 0) return null;
                const hasSelected = inside.some((t) => selected.includes(t.name));
                return (
                  <details
                    key={f.id}
                    open={hasSelected}
                    className="group bg-white border border-gray-200 rounded-xl"
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="text-gray-400 transition-transform group-open:rotate-90">▸</span>
                      <span className="font-medium">{f.name}</span>
                      <span className="text-xs text-gray-400">{inside.length}</span>
                      {hasSelected && <span className="ml-auto text-xs text-blue-600">選択中あり</span>}
                    </summary>
                    <div className="flex flex-wrap gap-2 px-3 pb-3">
                      {inside.map((t) => chip(t.name))}
                    </div>
                  </details>
                );
              })}
              {loose.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">{loose.map((t) => chip(t.name))}</div>
              )}
            </div>
          );
        })()}

        <p className="text-sm text-gray-500 mb-2">
          {selected.length > 0 && `「${selected.join("」と「")}」の両方が付いたリンク：`}
          {links.length} 件
        </p>

        <ul className="space-y-3">
          {links.map((link) => (
            <li
              key={link.id}
              className="bg-white border border-gray-200 rounded-xl p-4 flex items-start justify-between gap-4"
            >
              <div className="min-w-0">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium hover:underline break-all"
                >
                  {link.title ?? link.url}
                </a>
                <p className="text-xs text-gray-500 mt-0.5">
                  {hostname(link.url)}
                </p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {[...link.tags].sort(byTagOrder).map((t) => (
                    <Link
                      key={t.name}
                      href={toggleHref(t.name)}
                      className={`text-xs rounded-full px-2 py-0.5 ${
                        selected.includes(t.name)
                          ? "bg-blue-600 text-white"
                          : "bg-blue-50 text-blue-700 hover:bg-blue-100"
                      }`}
                    >
                      {t.name}
                    </Link>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 shrink-0">
                <Link
                  href={`/edit/${link.id}`}
                  className="text-sm text-gray-600 hover:underline"
                >
                  編集
                </Link>
                <form action={deleteLink}>
                  <input type="hidden" name="id" value={link.id} />
                  <button
                    type="submit"
                    className="text-sm text-red-600 hover:underline"
                  >
                    削除
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
