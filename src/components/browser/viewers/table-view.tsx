"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useRef, useState, useEffect } from "react";
import { Plus, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

/** 双击检测延迟（ms） */
const DOUBLE_CLICK_DELAY = 250;

/** 表格可选每页加载条数 */
export const TABLE_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

/** 通用表格组件 — 用于 Hash/List/Set/ZSet/Stream 等类型的数据展示 */
export function TableView({
  headers,
  rows,
  widths,
  expandedRow,
  onRowClick,
  onRowDoubleClick,
  addLabel,
  onAdd,
  totalCount,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  widths: string[];
  /** 当前展开的行索引 */
  expandedRow?: number | null;
  /** 单击行回调（展开/折叠） */
  onRowClick?: (rowIdx: number) => void;
  /** 双击行回调（打开编辑弹窗） */
  onRowDoubleClick?: (rowIdx: number) => void;
  addLabel: string;
  onAdd: () => void;
  /** 分页：总条目数 */
  totalCount?: number;
  /** 分页：当前页码（0-based） */
  page?: number;
  /** 分页：每页条数 */
  pageSize?: number;
  /** 分页：翻页回调 */
  onPageChange?: (page: number) => void;
  /** 分页：每页条数变更回调 */
  onPageSizeChange?: (pageSize: number) => void;
}) {
  const { t } = useTranslation();
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 区分单击和双击 */
  const handleClick = useCallback(
    (rowIdx: number) => {
      if (clickTimerRef.current) {
        // 双击：取消单击，触发双击
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
        onRowDoubleClick?.(rowIdx);
      } else {
        // 单击：延迟执行，等待可能的双击
        clickTimerRef.current = setTimeout(() => {
          clickTimerRef.current = null;
          onRowClick?.(rowIdx);
        }, DOUBLE_CLICK_DELAY);
      }
    },
    [onRowClick, onRowDoubleClick],
  );

  const hasPagination =
    totalCount != null && page != null && pageSize != null && onPageChange;
  const totalPages = hasPagination
    ? Math.max(1, Math.ceil(totalCount / pageSize))
    : 1;
  const currentPage = page ?? 0;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-auto p-4 pb-3">
        <div className="rounded-[8px] border border-border/70 overflow-hidden">
          <table className="w-full text-xs text-left table-fixed">
            <thead className="text-xs font-medium text-muted-foreground bg-muted/65 backdrop-blur-md sticky top-0 z-10">
              <tr>
                {headers.map((h, i) => (
                  <th
                    key={i}
                    className={`px-3 py-2 border-b border-border/70 font-medium ${widths[i] || ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono text-xs">
              {rows.map((cells, rowIdx) => (
                <tr
                  key={rowIdx}
                  className={`border-b border-border/50 last:border-b-0 even:bg-muted/15 hover:bg-accent/60 group cursor-pointer transition-colors ${
                    expandedRow === rowIdx ? "bg-primary/[0.06]" : ""
                  }`}
                  onClick={() => handleClick(rowIdx)}
                >
                  {cells.map((cell, cellIdx) => (
                    <td
                      key={cellIdx}
                      className={`px-3 py-1.5 text-xs ${
                        expandedRow !== rowIdx ? "overflow-hidden" : ""
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {/* 添加按钮在表格内部底部 */}
          <div className="px-3 py-1.5 border-t border-border/60 bg-muted/20">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdd();
              }}
              className="text-xs text-primary hover:text-primary/80 inline-flex items-center gap-1 font-medium px-1.5 py-0.5 rounded-[5px] hover:bg-primary/10 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {addLabel}
            </button>
          </div>
        </div>
      </div>
      {/* 分页控件（macOS Status Bar） */}
      {hasPagination && totalCount > 0 && (
        <div className="h-7 px-4 text-[11px] tabular-nums bg-muted/30 border-t border-border/70 flex items-center justify-between gap-3 text-muted-foreground shrink-0">
          <span>
            {t("pagination.showing", {
              from: currentPage * pageSize + 1,
              to: Math.min((currentPage + 1) * pageSize, totalCount),
              total: totalCount,
            })}
          </span>
          <div className="flex items-center gap-2.5">
            {onPageSizeChange && (
              <div className="flex items-center gap-1.5">
                <span>{t("pagination.perPage")}</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(val) => onPageSizeChange(Number(val))}
                >
                  <SelectTrigger
                    size="sm"
                    className="h-6 w-16 text-xs tabular-nums"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {TABLE_PAGE_SIZE_OPTIONS.map((size) => (
                      <SelectItem
                        key={size}
                        value={String(size)}
                        className="tabular-nums"
                      >
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                className="h-5 w-5 inline-flex items-center justify-center rounded-[4px] hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                disabled={currentPage <= 0}
                onClick={() => onPageChange(currentPage - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-medium text-foreground tabular-nums">
                {currentPage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="h-5 w-5 inline-flex items-center justify-center rounded-[4px] hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                disabled={currentPage >= totalPages - 1}
                onClick={() => onPageChange(currentPage + 1)}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 行操作按钮 — 仅删除 */
export function RowActions({ onDelete }: { onDelete?: () => void }) {
  return (
    <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="rounded-[4px] p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/** 可截断的值显示组件 — 默认单行截断，展开时完整显示，截断时 hover 显示 Tooltip */
export function TruncatedValue({
  value,
  expanded,
  className,
}: {
  value: string;
  expanded: boolean;
  className?: string;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);

  useEffect(() => {
    const el = textRef.current;
    if (el && !expanded) {
      setIsTruncated(el.scrollWidth > el.clientWidth);
    }
  }, [value, expanded]);

  if (expanded) {
    return (
      <span
        className={`block whitespace-pre-wrap break-all text-foreground/80 font-mono text-xs max-h-40 overflow-auto ${className || ""}`}
      >
        {value}
      </span>
    );
  }

  const truncatedEl = (
    <span
      ref={textRef}
      className={`block truncate text-foreground/80 font-mono text-xs ${className || ""}`}
    >
      {value}
    </span>
  );

  if (!isTruncated) return truncatedEl;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{truncatedEl}</TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        className="max-w-md max-h-60 overflow-auto"
      >
        <pre className="whitespace-pre-wrap text-xs font-mono break-all">
          {value}
        </pre>
      </TooltipContent>
    </Tooltip>
  );
}
