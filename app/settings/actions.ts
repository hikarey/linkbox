"use server";

import { randomBytes, createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase-server";

// トークンを発行して、合言葉そのものを返す（DBにはハッシュだけ保存）
export async function createToken(_prev: string | null): Promise<string | null> {
  const supabase = await createClient();

  const token = "lb_" + randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const { error } = await supabase
    .from("api_tokens")
    .insert({ token_hash: tokenHash });

  if (error) {
    console.error("トークン発行に失敗:", error.message);
    return null;
  }

  revalidatePath("/settings");
  return token;
}

export async function deleteToken(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  if (!id) return;

  await supabase.from("api_tokens").delete().eq("id", id);
  revalidatePath("/settings");
}

// タグの並び順とフォルダをまとめて保存する（items = 新しい順番のタグ）
export async function saveTagLayout(
  items: { id: number; folderId: number | null }[]
): Promise<boolean> {
  const supabase = await createClient();
  if (
    !Array.isArray(items) ||
    !items.every(
      (it) =>
        Number.isInteger(it.id) &&
        (it.folderId === null || Number.isInteger(it.folderId))
    )
  ) {
    return false;
  }

  // 自分のタグとフォルダだけ（RLSで他人の分は見えない）
  const [{ data: tags }, { data: folders }] = await Promise.all([
    supabase.from("tags").select("id, position, folder_id"),
    supabase.from("tag_folders").select("id"),
  ]);
  if (!tags || !folders) return false;
  const current = new Map(tags.map((t) => [t.id, t]));
  const myFolders = new Set(folders.map((f) => f.id));

  // 他人のフォルダや消えたフォルダには入れない
  const order = items
    .filter((it) => current.has(it.id))
    .map((it) => ({
      id: it.id,
      folderId: it.folderId !== null && myFolders.has(it.folderId) ? it.folderId : null,
    }));
  // 送られてこなかったタグ（別の画面で新しく作られた等）は後ろに付ける
  const sent = new Set(order.map((o) => o.id));
  for (const t of tags) {
    if (!sent.has(t.id)) order.push({ id: t.id, folderId: t.folder_id });
  }

  // 変わったものだけ書き換える
  const results = await Promise.all(
    order
      .map((o, position) => ({ ...o, position }))
      .filter((o) => {
        const c = current.get(o.id)!;
        return c.position !== o.position || c.folder_id !== o.folderId;
      })
      .map((o) =>
        supabase
          .from("tags")
          .update({ position: o.position, folder_id: o.folderId })
          .eq("id", o.id)
      )
  );
  if (results.some((r) => r.error)) return false;

  revalidatePath("/settings");
  revalidatePath("/");
  return true;
}

export async function createFolder(formData: FormData) {
  const supabase = await createClient();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const { data: last } = await supabase
    .from("tag_folders")
    .select("position")
    .order("position", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase
    .from("tag_folders")
    .insert({ name, position: (last?.position ?? -1) + 1 });
  if (error) console.error("フォルダ作成に失敗:", error.message);

  revalidatePath("/settings");
  revalidatePath("/");
}

export async function renameFolder(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return;

  const { error } = await supabase.from("tag_folders").update({ name }).eq("id", id);
  if (error) console.error("フォルダ名の変更に失敗:", error.message);

  revalidatePath("/settings");
  revalidatePath("/");
}

// フォルダを消す（中のタグは消えずに「フォルダなし」に戻る）
export async function deleteFolder(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  if (!id) return;

  await supabase.from("tag_folders").delete().eq("id", id);
  revalidatePath("/settings");
  revalidatePath("/");
}

// フォルダの並びを1つ上（-1）か下（+1）へ
export async function moveFolder(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  const dir = Number(formData.get("dir"));
  if (!id || (dir !== -1 && dir !== 1)) return;

  const { data: folders } = await supabase
    .from("tag_folders")
    .select("id")
    .order("position", { ascending: true, nullsFirst: false })
    .order("id");
  if (!folders) return;

  const ids = folders.map((f) => f.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];

  await Promise.all(
    ids.map((folderId, position) =>
      supabase.from("tag_folders").update({ position }).eq("id", folderId)
    )
  );

  revalidatePath("/settings");
  revalidatePath("/");
}
