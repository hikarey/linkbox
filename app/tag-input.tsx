"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

type TagOption = { name: string; folderId: number | null };
type Folder = { id: number; name: string };

// サーバー側（parseTags）と同じ整え方
const normalize = (s: string) => s.trim().toLowerCase();

export function TagInput({
  options,
  folders,
  defaultValue = "",
  name = "tags",
}: {
  options: TagOption[];
  folders: Folder[];
  defaultValue?: string;
  name?: string;
}) {
  const initial = useMemo(
    () => [...new Set(defaultValue.split(/[,、]/).map(normalize).filter(Boolean))],
    [defaultValue]
  );
  const [values, setValues] = useState<string[]>(initial);
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  // 追加が終わってフォームが空に戻ったら、こちらも空に戻す
  useEffect(() => {
    const form = wrapRef.current?.closest("form");
    if (!form) return;
    const onReset = () => {
      setValues(initial);
      setDraft("");
      setPickerOpen(false);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initial]);

  const q = normalize(draft);
  const suggestions = useMemo(() => {
    if (!q) return [];
    const hits = options.filter((o) => o.name.includes(q) && !values.includes(o.name));
    // 先頭が一致するものを先に
    hits.sort((a, b) => Number(!a.name.startsWith(q)) - Number(!b.name.startsWith(q)));
    return hits.slice(0, 8).map((o) => o.name);
  }, [q, options, values]);
  const canCreate = q !== "" && !values.includes(q) && !options.some((o) => o.name === q);
  // 候補 + 「新しく作る」の行
  const rows = canCreate ? [...suggestions, `__new__${q}`] : suggestions;
  const showList = focused && rows.length > 0;

  function add(tag: string) {
    const t = normalize(tag);
    if (t && !values.includes(t)) setValues((v) => [...v, t]);
    setDraft("");
    setActive(0);
  }
  function remove(tag: string) {
    setValues((v) => v.filter((x) => x !== tag));
  }
  function togglePick(tag: string) {
    if (values.includes(tag)) remove(tag);
    else add(tag);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return; // 日本語の変換中は何もしない
    if (e.key === "ArrowDown" && showList) {
      e.preventDefault();
      setActive((i) => (i + 1) % rows.length);
    } else if (e.key === "ArrowUp" && showList) {
      e.preventDefault();
      setActive((i) => (i - 1 + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      if (!draft.trim()) return; // 空なら普通に送信
      e.preventDefault();
      // 光っている候補を入れる
      const row = showList ? rows[active] : undefined;
      add(row && !row.startsWith("__new__") ? row : draft);
    } else if (e.key === "Escape") {
      setFocused(false);
    } else if (e.key === "Backspace" && draft === "" && values.length > 0) {
      remove(values[values.length - 1]);
    }
  }

  function onChange(text: string) {
    // 「、」や「,」を打ったらそこで1つ確定
    const parts = text.split(/[,、]/);
    if (parts.length > 1) {
      parts.slice(0, -1).forEach((p) => p.trim() && add(p));
      setDraft(parts[parts.length - 1]);
    } else {
      setDraft(text);
    }
    setActive(0);
  }

  const hidden = [...values, ...(q && !values.includes(q) ? [q] : [])].join(", ");
  const sections = [
    ...folders.map((f) => ({ key: `f${f.id}`, name: f.name, folderId: f.id as number | null })),
    { key: "none", name: folders.length > 0 ? "フォルダなし" : "", folderId: null },
  ];
  const folderIds = new Set(folders.map((f) => f.id));
  const inSection = (folderId: number | null) =>
    options.filter((o) =>
      folderId === null ? o.folderId === null || !folderIds.has(o.folderId) : o.folderId === folderId
    );

  return (
    <div ref={wrapRef} className="relative">
      <input type="hidden" name={name} value={hidden} />

      <div
        onClick={() => inputRef.current?.focus()}
        className="flex flex-wrap items-center gap-1 border border-gray-300 rounded-lg px-2 py-1.5 bg-white cursor-text focus-within:border-gray-900"
      >
        {values.map((v) => (
          <span key={v} className="flex items-center gap-1 rounded-full bg-blue-50 text-blue-700 text-sm pl-2 pr-1 py-0.5">
            {v}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                remove(v);
              }}
              aria-label={`${v} を外す`}
              className="rounded-full px-1 text-blue-400 hover:text-blue-900"
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={values.length === 0 ? "タグ（打つと候補が出ます）" : ""}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          className="flex-1 min-w-[8rem] outline-none py-0.5 text-base"
        />
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg py-1 text-sm"
        >
          {rows.map((r, i) => {
            const isNew = r.startsWith("__new__");
            const label = isNew ? r.slice(7) : r;
            return (
              <li
                key={r}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault(); // 入力欄からフォーカスを外さない
                  add(label);
                }}
                onMouseEnter={() => setActive(i)}
                className={`px-3 py-1.5 cursor-pointer ${i === active ? "bg-gray-100" : ""}`}
              >
                {isNew ? (
                  <span className="text-gray-500">
                    「<span className="text-gray-900">{label}</span>」を新しく作る
                  </span>
                ) : (
                  label
                )}
              </li>
            );
          })}
        </ul>
      )}

      {options.length > 0 && (
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            aria-expanded={pickerOpen}
            className="text-xs text-gray-500 hover:text-gray-900"
          >
            {pickerOpen ? "▾ 閉じる" : "▸ タグを選ぶ"}
          </button>
          {pickerOpen && (
            <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-3">
              {sections.map((s) => {
                const list = inSection(s.folderId);
                if (list.length === 0) return null;
                return (
                  <div key={s.key}>
                    {s.name && <p className="text-xs font-medium text-gray-500 mb-1.5">{s.name}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((o) => {
                        const on = values.includes(o.name);
                        return (
                          <button
                            key={o.name}
                            type="button"
                            onClick={() => togglePick(o.name)}
                            aria-pressed={on}
                            className={`text-sm rounded-full px-2.5 py-0.5 border ${
                              on
                                ? "bg-blue-600 border-blue-600 text-white"
                                : "bg-white border-gray-300 hover:bg-gray-100"
                            }`}
                          >
                            {on && "✓ "}
                            {o.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
