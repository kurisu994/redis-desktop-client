"use client";

import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useAppStore } from "@/stores/app-store";
import { useConnectionStore } from "@/stores/connection-store";
import { ExportConnectionsDialog } from "@/components/connection/export-connections-dialog";
import { ImportConnectionsDialog } from "@/components/connection/import-connections-dialog";
import { ConnectionItem } from "@/components/layout/connection-item";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useConnectionDrag } from "@/hooks/use-connection-drag";
import { Database, Download, PanelLeftClose, Plus, Upload } from "lucide-react";
import { listConnections } from "@/lib/tauri-api";
import { cn } from "@/lib/utils";

/** 全高 macOS Source List 侧边栏组件 — 连接列表 */
export function Sidebar() {
  const { t } = useTranslation();
  const { sidebarCollapsed, toggleSidebar } = useAppStore();
  const { connections, setConnections, openDialog } = useConnectionStore();
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const {
    getDragProps,
    handleContainerDragOver,
    handleContainerDrop,
    handleTopDragOver,
    handleTopDrop,
  } = useConnectionDrag();

  /** 初始化加载连接列表 */
  useEffect(() => {
    listConnections().then(setConnections).catch(console.error);
  }, [setConnections]);

  const isMacDesktop =
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

  if (sidebarCollapsed) {
    return null;
  }

  return (
    <aside className="w-56 border-r border-border/70 bg-sidebar backdrop-blur-xl flex flex-col shrink-0 select-none">
      {/* 顶部窗口拖拽头（macOS 避开红绿灯，其他平台展示应用图标与标题） */}
      <div
        data-tauri-drag-region
        className={cn(
          "h-10 pr-2 flex items-center shrink-0",
          isMacDesktop ? "pl-[76px] justify-end" : "pl-3 justify-between gap-2",
        )}
      >
        {!isMacDesktop && (
          <div
            data-tauri-drag-region
            className="flex items-center gap-2 min-w-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- Tauri 静态导出不支持 next/image */}
            <img
              src="/logo.png"
              alt="R"
              className="w-4 h-4 object-contain shrink-0 pointer-events-none"
            />
            <span className="text-xs font-semibold truncate pointer-events-none">
              {t("app.title")}
            </span>
          </div>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleSidebar();
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors shrink-0"
              aria-label={t("sidebar.collapse")}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("sidebar.collapse")}</TooltipContent>
        </Tooltip>
      </div>

      {/* Source List 分组标题栏（同时作为拖拽置顶落点） */}
      <div
        className="px-3 pt-2.5 pb-1 flex items-center justify-between shrink-0"
        onDragOver={handleTopDragOver}
        onDrop={handleTopDrop}
      >
        <button
          type="button"
          className="text-[11px] font-semibold tracking-wide text-muted-foreground/80 hover:text-foreground transition-colors"
          onClick={() => useAppStore.getState().activateTab("browser")}
        >
          {t("connection.title")}
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => openDialog()}
              className="p-0.5 rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              title={t("connection.new")}
              aria-label={t("connection.new")}
            >
              <Plus size={14} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("connection.new")}</TooltipContent>
        </Tooltip>
      </div>

      {/* 连接列表 */}
      <div
        className="flex-1 overflow-y-auto px-1.5 pb-2"
        onDragOver={handleContainerDragOver}
        onDrop={handleContainerDrop}
      >
        {connections.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-xs text-center px-4">
            <Database size={16} className="opacity-60" />
            <p className="mt-2 font-medium">{t("connection.noConnections")}</p>
            <p className="mt-1 opacity-60">
              {t("connection.noConnectionsDesc")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {connections.map((conn) => (
              <ConnectionItem
                key={conn.id}
                connection={conn}
                dragProps={getDragProps(conn.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* 底部 macOS Source List Footer Bar */}
      <div className="h-8 px-2 border-t border-border/60 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => openDialog()}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded-[5px] text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <Plus size={14} />
          <span>{t("connection.new")}</span>
        </button>
        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="h-6 w-6 inline-flex items-center justify-center rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                aria-label={t("connection.importConnections")}
              >
                <Download size={14} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{t("connection.importConnections")}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setShowExport(true)}
                className="h-6 w-6 inline-flex items-center justify-center rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                aria-label={t("connection.exportConnections")}
              >
                <Upload size={14} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{t("connection.exportConnections")}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* 导出/导入对话框 */}
      <ExportConnectionsDialog
        isOpen={showExport}
        onClose={() => setShowExport(false)}
      />
      <ImportConnectionsDialog
        isOpen={showImport}
        onClose={() => setShowImport(false)}
      />
    </aside>
  );
}
