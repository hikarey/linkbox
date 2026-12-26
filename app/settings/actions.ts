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

// タグの並び順をまとめて保存する（ids = 新しい順番のタグの id）
export async function saveTagOrder(ids: number[]): Promise<boolean> {
  const supabase = await createClient();
  if (!Array.isArray(ids) || !ids.every((n) => Number.isInteger(n))) return false;

  // 自分のタグだけ（RLSで他人の分は見えない）
  const { data: tags, error } = await supabase.from("tags").select("id, position");
  if (error || !tags) return false;
  const current = new Map(tags.map((t) => [t.id, t.position]));

  // 送られてこなかったタグ（別の画面で新しく作られた等）は後ろに付ける
  const order = ids.filter((id) => current.has(id));
  for (const t of tags) if (!order.includes(t.id)) order.push(t.id);

  // 番号が変わったものだけ書き換える
  const results = await Promise.all(
    order
      .map((id, position) => ({ id, position }))
      .filter(({ id, position }) => current.get(id) !== position)
      .map(({ id, position }) =>
        supabase.from("tags").update({ position }).eq("id", id)
      )
  );
  if (results.some((r) => r.error)) return false;

  revalidatePath("/settings");
  revalidatePath("/");
  return true;
}
