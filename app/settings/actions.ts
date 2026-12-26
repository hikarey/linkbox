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

// タグの並びを1つ上（-1）か下（+1）へ動かす
export async function moveTag(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  const dir = Number(formData.get("dir"));
  if (!id || (dir !== -1 && dir !== 1)) return;

  // 今の並び順で自分のタグを全部取る（RLSで自分の分だけ）
  const { data: tags } = await supabase
    .from("tags")
    .select("id")
    .order("position", { ascending: true, nullsFirst: false })
    .order("id");
  if (!tags) return;

  const ids = tags.map((t) => t.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];

  // 0, 1, 2... と番号を振り直す
  await Promise.all(
    ids.map((tagId, position) =>
      supabase.from("tags").update({ position }).eq("id", tagId)
    )
  );

  revalidatePath("/settings");
  revalidatePath("/");
}
