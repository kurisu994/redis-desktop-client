"use client";

import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyEntry } from "@/stores/browser-store";
import { useBrowserStore } from "@/stores/browser-store";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { ChevronRight, ChevronDown, Folder, Star, Loader2 } from "lucide-react";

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

interface TreeNode {
  name: string;
  fullPath: string;
  children: Map<string, TreeNode>;
  keys: KeyEntry[];
}

interface KeyTreeProps {
  keys: KeyEntry[];
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  loading?: boolean;
}

export interface KeyTreeHandle {
  /** 展开父级目录并滚动到当前选中的 Key */
  locateSelectedKey: () => void;
}

/** 获取 Key 的所有父级目录路径 */
function getParentPaths(key: string) {
  const parts = key.split(":");
  return parts
    .slice(0, -1)
    .map((_, index) => parts.slice(0, index + 1).join(":"));
}

/** 树形 Key 浏览器 — 按 : 分隔符构建命名空间层级，支持多选和收藏 */
export const KeyTree = forwardRef<KeyTreeHandle, KeyTreeProps>(function KeyTree(
  { keys, selectedKey, onSelectKey, loading },
  ref,
) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const leafRefs = useRef(new Map<string, HTMLDivElement>());
  const { checkedKeys, toggleCheckedKey, favorites, toggleFavorite } =
    useBrowserStore();
  const hasCheckedKeys = checkedKeys.size > 0;
  /** 当前选中 Key 的父级目录路径，用于只高亮命中的目录链 */
  const selectedParentPaths = useMemo(
    () => new Set(selectedKey ? getParentPaths(selectedKey) : []),
    [selectedKey],
  );

  /** 构建树结构 */
  const tree = useMemo(() => {
    const root: TreeNode = {
      name: "",
      fullPath: "",
      children: new Map(),
      keys: [],
    };

    for (const entry of keys) {
      const parts = entry.key.split(":");
      let current = root;

      if (parts.length === 1) {
        // 没有命名空间的 Key 放在根级
        root.keys.push(entry);
      } else {
        // 按命名空间逐级构建
        for (let i = 0; i < parts.length - 1; i++) {
          const part = parts[i];
          const path = parts.slice(0, i + 1).join(":");
          if (!current.children.has(part)) {
            current.children.set(part, {
              name: part,
              fullPath: path,
              children: new Map(),
              keys: [],
            });
          }
          current = current.children.get(part)!;
        }
        current.keys.push(entry);
      }
    }

    return root;
  }, [keys]);

  /** 切换文件夹展开状态 */
  const toggleFolder = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  /** 定位时自动展开父级目录，并在渲染完成后滚动到叶子节点 */
  useImperativeHandle(
    ref,
    () => ({
      locateSelectedKey: () => {
        if (!selectedKey) return;

        const parentPaths = getParentPaths(selectedKey);
        setExpanded((prev) => {
          const next = new Set(prev);
          parentPaths.forEach((path) => next.add(path));
          return next;
        });

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            leafRefs.current.get(selectedKey)?.scrollIntoView({
              block: "center",
              behavior: "smooth",
            });
          });
        });
      },
    }),
    [selectedKey],
  );

  /** 渲染文件夹节点 */
  const renderFolder = (node: TreeNode) => {
    const isExpanded = expanded.has(node.fullPath);
    const childCount = countKeys(node);
    const isSelectedParent = selectedParentPaths.has(node.fullPath);

    return (
      <div key={node.fullPath}>
        <button
          type="button"
          className={cn(
            "flex items-center gap-1.5 w-full rounded-[6px] py-1 px-2 text-[12.5px] cursor-pointer transition-colors",
            isSelectedParent
              ? "bg-primary/[0.08] text-primary hover:bg-primary/[0.12]"
              : "hover:bg-accent/70 text-foreground/85",
          )}
          onClick={() => toggleFolder(node.fullPath)}
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )}
          <Folder
            className={cn(
              "w-3.5 h-3.5 shrink-0",
              isSelectedParent ? "text-primary/80" : "text-amber-500/85",
            )}
          />
          <span
            className={cn(
              "truncate",
              isSelectedParent
                ? "text-primary font-medium"
                : "text-foreground/85",
            )}
          >
            {node.name}
          </span>
          <span
            className={cn(
              "tabular-nums text-[11px] ml-auto shrink-0",
              isSelectedParent ? "text-primary/70" : "text-muted-foreground",
            )}
          >
            {childCount}
          </span>
        </button>

        {isExpanded && (
          <div
            className={cn(
              "ml-3 border-l pl-1",
              isSelectedParent ? "border-primary/30" : "border-border/60",
            )}
          >
            {/* 子文件夹 */}
            {Array.from(node.children.values())
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((child) => renderFolder(child))}
            {/* 叶子节点 Key */}
            {node.keys
              .sort((a, b) => a.key.localeCompare(b.key))
              .map((entry) => renderLeaf(entry))}
          </div>
        )}
      </div>
    );
  };

  /** 渲染叶子节点（Key），含 checkbox 和收藏 */
  const renderLeaf = (entry: KeyEntry) => {
    const isSelected = selectedKey === entry.key;
    const isChecked = checkedKeys.has(entry.key);
    const isFavorite = favorites.has(entry.key);
    const parts = entry.key.split(":");
    const displayName = parts[parts.length - 1];

    return (
      <div
        key={entry.key}
        ref={(node) => {
          if (node) {
            leafRefs.current.set(entry.key, node);
          } else {
            leafRefs.current.delete(entry.key);
          }
        }}
        className={cn(
          "flex items-center gap-1.5 w-full rounded-[6px] py-1 px-2 text-[12.5px] cursor-pointer transition-colors group",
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
          <span className="truncate font-mono text-[12.5px] text-left">
            {displayName}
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
          <Star className={cn("w-3 h-3", isFavorite && "fill-amber-500")} />
        </button>
      </div>
    );
  };

  /** 递归计算 Key 数量 */
  function countKeys(node: TreeNode): number {
    let count = node.keys.length;
    for (const child of node.children.values()) {
      count += countKeys(child);
    }
    return count;
  }

  return (
    <div className="relative p-1.5 text-[12.5px] font-mono tracking-tight select-none">
      {/* 根级文件夹 */}
      {Array.from(tree.children.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((child) => renderFolder(child))}
      {/* 根级 Key（无命名空间） */}
      {tree.keys
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((entry) => renderLeaf(entry))}
      {loading && keys.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pt-12">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        </div>
      )}
    </div>
  );
});
