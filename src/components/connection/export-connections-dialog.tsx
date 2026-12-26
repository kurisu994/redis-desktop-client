"use client";

import { useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useTranslation } from "react-i18next";
import { useConnectionStore } from "@/stores/connection-store";
import { exportConnections } from "@/lib/tauri-api";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

/** 连接配置导出对话框 */
export function ExportConnectionsDialog({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { connections } = useConnectionStore();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [includePassword, setIncludePassword] = useState(false);
  const [exporting, setExporting] = useState(false);

  /** 全选/取消全选 */
  const toggleAll = () => {
    if (selectedIds.length === connections.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(connections.map((c) => c.id));
    }
  };

  /** 切换单个连接的选中状态 */
  const toggleId = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? [...prev, id] : prev.filter((i) => i !== id),
    );
  };

  /** 执行导出 */
  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const ids =
        selectedIds.length === connections.length ? undefined : selectedIds;
      const json = await exportConnections(ids, includePassword);

      // 使用 Tauri 文件对话框保存，或在浏览器端直接下载
      let saved = false;
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await save({
          defaultPath: "redis-connections.json",
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          await writeTextFile(filePath, json);
          saved = true;
        }
      } else {
        // 浏览器 mock：下载 JSON
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "redis-connections.json";
        a.click();
        URL.revokeObjectURL(url);
        saved = true;
      }
      if (saved) {
        toast.success(t("connection.exportSuccess"));
        onClose();
      }
    } catch (err) {
      console.error("导出连接失败:", err);
      toast.error(t("connection.exportFailed"));
    } finally {
      setExporting(false);
    }
  }, [selectedIds, includePassword, connections.length, onClose, t]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[440px] gap-4 p-5">
        <DialogHeader className="gap-0">
          <DialogTitle>{t("connection.exportConnections")}</DialogTitle>
          <DialogDescription className="sr-only" />
        </DialogHeader>
        <div className="space-y-3">
          {/* 连接选择分组卡 */}
          <div className="rounded-xl border border-border/70 bg-muted/25 overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-border/60 bg-muted/35">
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {t("browser.totalKeys", { count: selectedIds.length })}
              </span>
              <Button size="xs" variant="ghost" onClick={toggleAll}>
                {selectedIds.length === connections.length
                  ? t("browser.deselectAll")
                  : t("browser.selectAll")}
              </Button>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-border/50">
              {connections.map((c) => (
                <label
                  key={c.id}
                  htmlFor={`conn-${c.id}`}
                  className="flex items-center gap-2.5 px-3.5 py-2 cursor-pointer hover:bg-accent/50 transition-colors"
                >
                  <Checkbox
                    id={`conn-${c.id}`}
                    checked={selectedIds.includes(c.id)}
                    onCheckedChange={(checked) => toggleId(c.id, !!checked)}
                  />
                  <span className="text-[13px] font-medium text-foreground truncate">
                    {c.name || c.host}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground ml-auto shrink-0">
                    {c.host}:{c.port}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* 安全选项分组卡 */}
          <div className="rounded-xl border border-border/70 bg-muted/25 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <Checkbox
                id="include-password"
                checked={includePassword}
                onCheckedChange={(checked) => setIncludePassword(!!checked)}
              />
              <label
                htmlFor="include-password"
                className="text-[13px] font-medium text-foreground cursor-pointer"
              >
                {t("connection.includePassword")}
              </label>
            </div>
            {includePassword && (
              <div className="flex items-start gap-2 rounded-lg border border-[#FF9500]/30 bg-[#FF9500]/10 px-3 py-2 text-xs leading-relaxed text-[#9A5B00] dark:border-[#FF9F0A]/30 dark:bg-[#FF9F0A]/12 dark:text-[#FFB340]">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>{t("connection.includePasswordWarning")}</span>
              </div>
            )}
          </div>
        </div>
        <DialogFooter className="pt-1">
          <Button variant="outline" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button
            onClick={handleExport}
            disabled={exporting || selectedIds.length === 0}
          >
            {exporting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Download className="size-3.5" />
            )}
            {t("actions.export")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
