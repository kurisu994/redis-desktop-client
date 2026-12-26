"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import type { KeyEntry } from "@/stores/browser-store";
import { useBrowserStore } from "@/stores/browser-store";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import { Star, Loader2 } from "lucide-react";

/** Key 类型对应的纯净 Apple 语义色 */
const TYPE_COLORS: Record<string, string> = {
  string: "bg-emerald-500",
  hash: "bg-blue-500",
  list: "bg-orange-500",
  set: "bg-purple-500",
  zset: "bg-red-500",
  stream: "bg-cyan-500",
  rejson: "bg-amber-500",
};

/** Key 类型标签语义配色（适配亮暗双主题） */
const TYPE_LABEL_COLORS: Record<string, string> = {
  string: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
  hash: "text-blue-600 dark:text-blue-400 bg-blue-500/10",
  list: "text-orange-600 dark:text-orange-400 bg-orange-500/10",
  set: "text-purple-600 dark:text-purple-400 bg-purple-500/10",
  zset: "text-red-600 dark:text-red-400 bg-red-500/10",
  stream: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10",
  rejson: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
};

interface KeyListProps {
  keys: KeyEntry[];
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  loading?: boolean;
}

export interface KeyListHandle {
  /** 滚动到当前选中的 Key */
  locateSelectedKey: () => void;
}

/** 平铺 Key 列表 — 虚拟滚动，支持多选和收藏 */
export const KeyList = forwardRef<KeyListHandle, KeyListProps>(function KeyList(
  { keys, selectedKey, onSelectKey, loading },
  ref,
) {
  const { checkedKeys, toggleCheckedKey, favorites, toggleFavorite } =
    useBrowserStore();
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const hasCheckedKeys = checkedKeys.size > 0;

  /** 定位到当前选中的 Key，并滚动到列表中间 */
  useImperativeHandle(
    ref,
    () => ({
      locateSelectedKey: () => {
        if (!selectedKey) return;

        const index = keys.findIndex((entry) => entry.key === selectedKey);
        if (index < 0) return;

        virtuosoRef.current?.scrollToIndex({
          index,
          align: "center",
          behavior: "smooth",
        });
      },
    }),
    [keys, selectedKey],
  );

  return (
    <div className="relative h-full">
      <Virtuoso
        ref={virtuosoRef}
        data={keys}
        itemContent={(_, entry) => {
          const isSelected = selectedKey === entry.key;
          const isChecked = checkedKeys.has(entry.key);
          const isFavorite = favorites.has(entry.key);
          return (
            <div className="py-[1px]">
              <div
                className={cn(
                  "flex items-center gap-1.5 mx-1.5 rounded-[6px] py-1 px-2 text-[12.5px] transition-colors group",
                  isSelected
                    ? "bg-primary/14 text-primary font-medium"
                    : "hover:bg-accent/70 text-foreground/85",
                )}
              >
                {/* 多选复选框：默认隐藏，悬停或已有勾选项时显现 */}
                <Checkbox
                  checked={isChecked}
                  onCheckedChange={() => toggleCheckedKey(entry.key)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={entry.key}
                  className={cn(
                    "size-3.5 rounded-[4px] shrink-0 transition-opacity",
                    isChecked || hasCheckedKeys
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                  )}
                />
                {/* 可点击区域 */}
                <button
                  type="button"
                  className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
                  onClick={() => onSelectKey(entry.key)}
                >
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full shrink-0",
                      TYPE_COLORS[entry.key_type] || "bg-muted-foreground",
                    )}
                  />
                  <span className="truncate font-mono text-[12.5px] flex-1 text-left">
                    {entry.key}
                  </span>
                </button>
                {/* 收藏按钮 */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(entry.key);
                  }}
                  className={cn(
                    "shrink-0 p-0.5 rounded-[4px] transition-opacity",
                    isFavorite
                      ? "text-amber-500 opacity-100"
                      : "text-muted-foreground opacity-0 group-hover:opacity-60 hover:!opacity-100",
                  )}
                >
                  <Star
                    className={cn("w-3 h-3", isFavorite && "fill-amber-500")}
                  />
                </button>
                {/* 类型标签 */}
                <span
                  className={cn(
                    "text-[10px] px-1.5 py-0.5 rounded-[4px] shrink-0 uppercase font-medium",
                    TYPE_LABEL_COLORS[entry.key_type] ||
                      "text-muted-foreground bg-accent",
                  )}
                >
                  {entry.key_type}
                </span>
              </div>
            </div>
          );
        }}
      />
      {loading && keys.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pt-12">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        </div>
      )}
    </div>
  );
});
