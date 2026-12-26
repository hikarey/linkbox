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
import { saveTagOrder } from "./actions";

type Tag = { id: number; name: string; count: number };

function Chip({ tag, onTop }: { tag: Tag; onTop: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: tag.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center rounded-full border bg-white text-sm select-none ${
        isDragging ? "border-gray-900 shadow-md z-10 relative" : "border-gray-300"
      }`}
    >
      <span
        {...attributes}
        {...listeners}
        className="pl-3 pr-1 py-1.5 cursor-grab active:cursor-grabbing touch-none"
      >
        {tag.name}
        <span className="ml-1 text-xs text-gray-400">{tag.count}</span>
      </span>
      <button
        type="button"
        onClick={onTop}
        aria-label={`${tag.name} を先頭へ`}
        title="先頭へ"
        className="px-2 py-1.5 text-xs text-gray-400 hover:text-gray-900"
      >
        ⤒
      </button>
    </li>
  );
}

export function TagSorter({ initial }: { initial: Tag[] }) {
  const [tags, setTags] = useState(initial);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const [, startTransition] = useTransition();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // スマホは長押し（0.2秒）でつかむ。普通のスクロールと区別するため
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function save(next: Tag[]) {
    setTags(next);
    setStatus("saving");
    startTransition(async () => {
      const ok = await saveTagOrder(next.map((t) => t.id));
      setStatus(ok ? "saved" : "error");
    });
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = tags.findIndex((t) => t.id === active.id);
    const to = tags.findIndex((t) => t.id === over.id);
    save(arrayMove(tags, from, to));
  }

  function sortBy(kind: "count" | "name") {
    const next = [...tags].sort((a, b) =>
      kind === "count" ? b.count - a.count : a.name.localeCompare(b.name, "ja")
    );
    save(next);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <span className="text-gray-500">全 {tags.length} 個 · まとめて並べる：</span>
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

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={tags.map((t) => t.id)} strategy={rectSortingStrategy}>
          <ul className="flex flex-wrap gap-2">
            {tags.map((t, i) => (
              <Chip
                key={t.id}
                tag={t}
                onTop={() => i > 0 && save(arrayMove(tags, i, 0))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}
