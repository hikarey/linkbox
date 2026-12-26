"use client";

import { useState, useTransition } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { saveTagLayout } from "./actions";

type Tag = { id: number; name: string; count: number; folderId: number | null };
type Folder = { id: number; name: string };

function Chip({
  tag,
  selected,
  selecting,
  onToggle,
  onTop,
  onDropHere,
}: {
  tag: Tag;
  selected: boolean;
  selecting: boolean;
  onToggle: () => void;
  onTop: () => void;
  onDropHere: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: tag.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center rounded-full border text-sm select-none ${
        isDragging
          ? "border-gray-900 shadow-md z-10 relative bg-white"
          : selected
          ? "border-blue-600 bg-blue-50 text-blue-800"
          : "border-gray-300 bg-white"
      }`}
    >
      {selecting && !selected && (
        <button
          type="button"
          onClick={onDropHere}
          aria-label={`選んだタグを ${tag.name} の前へ`}
          title="選んだタグをこの前へ"
          className="pl-2 pr-1 py-1.5 text-xs text-blue-600 hover:text-blue-900"
        >
          ⇥
        </button>
      )}
      <span
        {...attributes}
        {...listeners}
        onClick={onToggle}
        aria-pressed={selected}
        className={`${selecting && !selected ? "pl-1" : "pl-3"} pr-1 py-1.5 cursor-grab active:cursor-grabbing touch-none`}
      >
        {selected && "✓ "}
        {tag.name}
        <span className="ml-1 text-xs text-gray-400">{tag.count}</span>
      </span>
      {!selecting && (
        <button
          type="button"
          onClick={onTop}
          aria-label={`${tag.name} をフォルダの先頭へ`}
          title="先頭へ"
          className="px-2 py-1.5 text-xs text-gray-400 hover:text-gray-900"
        >
          ⤒
        </button>
      )}
      {selecting && <span className="pr-2" />}
    </li>
  );
}

export function TagSorter({ initial, folders }: { initial: Tag[]; folders: Folder[] }) {
  const [tags, setTags] = useState(initial);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const [, startTransition] = useTransition();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const selecting = picked.size > 0;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // スマホは長押し（0.2秒）でつかむ。普通のスクロールと区別するため
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // 表示する区切り：フォルダ順 → 最後に「フォルダなし」
  const sections: { key: string; folderId: number | null; name: string }[] = [
    ...folders.map((f) => ({ key: `f${f.id}`, folderId: f.id, name: f.name })),
    { key: "none", folderId: null, name: "フォルダなし" },
  ];
  const tagsIn = (list: Tag[], folderId: number | null) =>
    list.filter((t) => t.folderId === folderId);

  // 区切りごとの並びをつなげて、全体の順番にする
  function flatten(bySection: Map<number | null, Tag[]>) {
    return sections.flatMap((s) => bySection.get(s.folderId) ?? []);
  }
  function groupAll(list: Tag[]) {
    return new Map(sections.map((s) => [s.folderId, tagsIn(list, s.folderId)]));
  }

  function save(next: Tag[]) {
    const ordered = flatten(groupAll(next));
    setTags(ordered);
    setStatus("saving");
    startTransition(async () => {
      const ok = await saveTagLayout(ordered.map((t) => ({ id: t.id, folderId: t.folderId })));
      setStatus(ok ? "saved" : "error");
    });
  }

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // 選んだタグを、今の並びのまま まとめて動かす
  function movePicked(where: "top" | "bottom" | { before: number } | { folder: number | null }) {
    const groups = groupAll(tags);
    const chosen = tags.filter((t) => picked.has(t.id));
    for (const [k, list] of groups) groups.set(k, list.filter((t) => !picked.has(t.id)));

    if (where === "top" || where === "bottom") {
      // それぞれ今のフォルダの中で先頭・末尾へ
      for (const s of sections) {
        const mine = chosen.filter((t) => t.folderId === s.folderId);
        const rest = groups.get(s.folderId) ?? [];
        groups.set(s.folderId, where === "top" ? [...mine, ...rest] : [...rest, ...mine]);
      }
    } else if ("before" in where) {
      // 押したタグの前へ（そのタグのフォルダに入る）
      const target = tags.find((t) => t.id === where.before);
      if (!target) return;
      const rest = groups.get(target.folderId) ?? [];
      const at = rest.findIndex((t) => t.id === target.id);
      const moved = chosen.map((t) => ({ ...t, folderId: target.folderId }));
      groups.set(target.folderId, [...rest.slice(0, at), ...moved, ...rest.slice(at)]);
    } else {
      // フォルダの末尾へ
      const rest = groups.get(where.folder) ?? [];
      const moved = chosen.map((t) => ({ ...t, folderId: where.folder }));
      groups.set(where.folder, [...rest, ...moved]);
    }
    setPicked(new Set());
    save(flatten(groups));
  }

  function onDragEnd(folderId: number | null, e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const groups = groupAll(tags);
    const list = groups.get(folderId) ?? [];
    const from = list.findIndex((t) => t.id === active.id);
    const to = list.findIndex((t) => t.id === over.id);
    if (from < 0 || to < 0) return;
    groups.set(folderId, arrayMove(list, from, to));
    save(flatten(groups));
  }

  function moveToTop(tag: Tag) {
    const groups = groupAll(tags);
    const list = groups.get(tag.folderId) ?? [];
    groups.set(tag.folderId, [tag, ...list.filter((t) => t.id !== tag.id)]);
    save(flatten(groups));
  }

  function sortBy(kind: "count" | "name") {
    const cmp = (a: Tag, b: Tag) =>
      kind === "count" ? b.count - a.count : a.name.localeCompare(b.name, "ja");
    save([...tags].sort(cmp));
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <span className="text-gray-500">全 {tags.length} 個 · フォルダの中をまとめて：</span>
        <button
          type="button"
          onClick={() => sortBy("count")}
          className="rounded-lg border border-gray-300 px-2 py-1 hover:bg-gray-100"
        >
          よく使う順
        </button>
        <button
          type="button"
          onClick={() => sortBy("name")}
          className="rounded-lg border border-gray-300 px-2 py-1 hover:bg-gray-100"
        >
          名前順
        </button>
        <span className="ml-auto text-xs text-gray-500" aria-live="polite">
          {status === "saving" && "保存中…"}
          {status === "saved" && "保存しました"}
          {status === "error" && <span className="text-red-600">保存できませんでした</span>}
        </span>
      </div>

      {selecting && (
        <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-gray-900 px-3 py-2 text-sm text-white">
          <span>{picked.size} 個選択中</span>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value === "") return;
              movePicked({ folder: e.target.value === "none" ? null : Number(e.target.value) });
            }}
            className="rounded-lg bg-white/15 px-2 py-1 text-white [&>option]:text-gray-900"
            aria-label="選んだタグを入れるフォルダ"
          >
            <option value="">フォルダへ移動…</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value="none">フォルダなし</option>
          </select>
          <button type="button" onClick={() => movePicked("top")} className="rounded-lg bg-white/15 px-2 py-1 hover:bg-white/25">
            先頭へ
          </button>
          <button type="button" onClick={() => movePicked("bottom")} className="rounded-lg bg-white/15 px-2 py-1 hover:bg-white/25">
            末尾へ
          </button>
          <span className="text-xs text-white/70">または ⇥ を押したタグの前へ</span>
          <button type="button" onClick={() => setPicked(new Set())} className="ml-auto text-xs underline">
            選択をやめる
          </button>
        </div>
      )}

      <div className="space-y-4">
        {sections.map((s) => {
          const list = tagsIn(tags, s.folderId);
          if (s.folderId === null && list.length === 0 && folders.length > 0) return null;
          return (
            <div key={s.key}>
              {folders.length > 0 && (
                <h3 className="text-xs font-medium text-gray-500 mb-2">
                  {s.name}
                  <span className="ml-1 text-gray-400">{list.length}</span>
                </h3>
              )}
              {list.length === 0 ? (
                <p className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg px-3 py-2">
                  タグを選んで「フォルダへ移動」から入れられます
                </p>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e) => onDragEnd(s.folderId, e)}
                >
                  <SortableContext items={list.map((t) => t.id)} strategy={rectSortingStrategy}>
                    <ul className="flex flex-wrap gap-2">
                      {list.map((t, i) => (
                        <Chip
                          key={t.id}
                          tag={t}
                          selected={picked.has(t.id)}
                          selecting={selecting}
                          onToggle={() => toggle(t.id)}
                          onTop={() => i > 0 && moveToTop(t)}
                          onDropHere={() => movePicked({ before: t.id })}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
