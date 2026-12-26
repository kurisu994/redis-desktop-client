"use client";

import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useBrowserStore } from "@/stores/browser-store";
import type { KeyEntry } from "@/stores/browser-store";
import {
  Search,
  RefreshCw,
  Plus,
  List,
  FolderTree,
  Download,
  Upload,
  X,
  Loader2,
  Star,
  Crosshair,
} from "lucide-react";
import { KeyDialog } from "./key-dialog";
import { ExportDialog } from "./export-dialog";
import { ImportDialog } from "./import-dialog";

const DEFAULT_VISIBLE_DB_COUNT = 16;

interface KeyToolbarProps {
  onRefresh: () => void;
  onSearch: (pattern?: string) => void;
  onLocateSelectedKey: () => void;
  onKeyCreated: (entry: KeyEntry) => void;
}

function getVisibleDbNumbers(
  dbCount: number,
  dbList: { db: number; size: number }[],
  selectedDb: number,
) {
  const visibleDbs = new Set<number>();
  const normalizedDbCount = Math.max(0, dbCount);
  const baseDbCount = Math.min(normalizedDbCount, DEFAULT_VISIBLE_DB_COUNT);

  for (let db = 0; db < baseDbCount; db += 1) {
    visibleDbs.add(db);
  }

  // 避免配置了 256 个 DB 的实例把大量空库塞进菜单；高位库只有有数据或已选中时才展示。
  dbList.forEach((info) => {
    if (
      info.size > 0 &&
      info.db >= DEFAULT_VISIBLE_DB_COUNT &&
      info.db < normalizedDbCount
    ) {
      visibleDbs.add(info.db);
    }
  });

  if (selectedDb >= 0 && selectedDb < normalizedDbCount) {
    visibleDbs.add(selectedDb);
  }

  return Array.from(visibleDbs).sort((a, b) => a - b);
}

/** 工具栏 — db 选择器 + 刷新 + 搜索 + 视图切换 + 新建 Key */
export function KeyToolbar({
  onRefresh,
  onSearch,
  onLocateSelectedKey,
  onKeyCreated,
}: KeyToolbarProps) {
  const { t } = useTranslation();
  const {
    selectedDb,
    setSelectedDb,
    dbList,
    dbCount,
    viewMode,
    setViewMode,
    filterPattern,
    setFilterPattern,
    selectedKey,
    loading,
    resetBrowser,
    showFavoritesOnly,
    setShowFavoritesOnly,
  } = useBrowserStore();
  const [showNewKey, setShowNewKey] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);

  /** 切换数据库 */
  const handleDbChange = (val: string) => {
    if (val !== undefined) {
      const db = parseInt(val, 10);
      setSelectedDb(db);
      resetBrowser();
    }
  };

  /** 搜索提交 */
  const handleSearchSubmit = (e: React.KeyboardEvent) => {
    if (loading) return;
    if (e.key === "Enter") {
      onSearch(filterPattern);
    }
  };

  // 构建 db 选项列表
  const dbOptions = getVisibleDbNumbers(dbCount, dbList, selectedDb).map(
    (i) => {
      const info = dbList.find((d) => d.db === i);
      return {
        value: String(i),
        label: `db${i}`,
        count: info?.size ?? 0,
      };
    },
  );

  return (
    <>
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/70 bg-background/70 backdrop-blur-md shrink-0">
        {/* 数据库选择器 */}
        <Select value={String(selectedDb)} onValueChange={handleDbChange}>
          <SelectTrigger
            className="w-32 h-7 text-[13px] tabular-nums"
            aria-label={t("connection.database")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {dbOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                <div className="flex justify-between items-center w-full tabular-nums">
                  <span>{opt.label}</span>
                  {opt.count > 0 && (
                    <span className="text-muted-foreground text-xs ml-2 tabular-nums">
                      {opt.count}
                    </span>
                  )}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* 刷新按钮 */}
        <Button
          size="icon"
          variant="outline"
          onClick={onRefresh}
          disabled={loading}
          aria-label={t("actions.refresh")}
          className="h-7 w-7"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
        </Button>

        {/* 搜索框（macOS Search Field） */}
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            className="h-7 text-[13px] pl-7 pr-7 rounded-[6px] bg-black/[0.045] dark:bg-white/[0.07] border-transparent shadow-none focus-visible:bg-background focus-visible:border-ring"
            placeholder={t("browser.filterKeys")}
            value={filterPattern}
            onChange={(e) => setFilterPattern(e.target.value)}
            onKeyDown={handleSearchSubmit}
            disabled={loading}
            data-search-input="true"
          />
          {filterPattern && (
            <button
              type="button"
              disabled={loading}
              aria-label={t("actions.close")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:pointer-events-none disabled:opacity-40"
              onClick={() => {
                setFilterPattern("");
                onSearch("");
              }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex-1" />

        {/* 定位当前选中的 Key */}
        <Button
          size="icon"
          variant="outline"
          onClick={onLocateSelectedKey}
          disabled={!selectedKey}
          aria-label={t("browser.locateSelectedKey")}
          title={t("browser.locateSelectedKey")}
          className="h-7 w-7"
        >
          <Crosshair className="w-3.5 h-3.5" />
        </Button>

        {/* 视图切换（macOS Segmented Control） */}
        <div className="inline-flex items-center rounded-[7px] bg-black/[0.06] dark:bg-white/[0.08] p-[2px]">
          <button
            type="button"
            className={`h-6 w-7 inline-flex items-center justify-center rounded-[5px] transition-all ${
              viewMode === "tree"
                ? "bg-background dark:bg-white/[0.16] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setViewMode("tree")}
            title={t("browser.treeView")}
            aria-label={t("browser.treeView")}
          >
            <FolderTree className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className={`h-6 w-7 inline-flex items-center justify-center rounded-[5px] transition-all ${
              viewMode === "flat"
                ? "bg-background dark:bg-white/[0.16] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setViewMode("flat")}
            title={t("browser.flatView")}
            aria-label={t("browser.flatView")}
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 收藏筛选 */}
        <button
          type="button"
          className={`h-7 w-7 inline-flex items-center justify-center rounded-[6px] border shadow-2xs transition-colors ${
            showFavoritesOnly
              ? "border-amber-500/35 bg-amber-500/12 text-amber-500 hover:bg-amber-500/18"
              : "border-border/80 bg-background/80 text-muted-foreground hover:bg-accent/80 hover:text-foreground dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
          }`}
          onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
          title={
            showFavoritesOnly
              ? t("browser.showAll")
              : t("browser.showFavorites")
          }
          aria-label={
            showFavoritesOnly
              ? t("browser.showAll")
              : t("browser.showFavorites")
          }
        >
          <Star
            className={`w-3.5 h-3.5 ${showFavoritesOnly ? "fill-amber-500" : ""}`}
          />
        </button>

        {/* 新建 Key */}
        <Button onClick={() => setShowNewKey(true)}>
          <Plus className="w-3.5 h-3.5" />
          {t("browser.newKey")}
        </Button>

        {/* 导入导出 */}
        <Button
          size="icon"
          variant="outline"
          onClick={() => setShowExport(true)}
          aria-label={t("actions.export")}
          title={t("actions.export")}
          className="h-7 w-7"
        >
          <Download className="w-3.5 h-3.5" />
        </Button>
        <Button
          size="icon"
          variant="outline"
          onClick={() => setShowImport(true)}
          aria-label={t("actions.import")}
          title={t("actions.import")}
          className="h-7 w-7"
        >
          <Upload className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* 新建 Key 对话框 */}
      {showNewKey && (
        <KeyDialog
          isOpen={showNewKey}
          onClose={() => setShowNewKey(false)}
          onCreated={(entry) => {
            setShowNewKey(false);
            onKeyCreated(entry);
          }}
        />
      )}

      {/* 导出对话框 */}
      <ExportDialog isOpen={showExport} onClose={() => setShowExport(false)} />

      {/* 导入对话框 */}
      <ImportDialog
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        onImportComplete={onRefresh}
      />
    </>
  );
}
