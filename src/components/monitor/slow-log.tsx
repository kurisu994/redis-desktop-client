"use client";

import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { RefreshCw, Trash2 } from "lucide-react";
import type { SlowLogEntry } from "@/lib/tauri-api";

/** 慢查询日志列表 */
export function SlowLog({
  entries,
  onRefresh,
  onReset,
}: {
  entries: SlowLogEntry[];
  onRefresh: () => void;
  onReset: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col h-full gap-2.5">
      {/* 工具栏 */}
      <div className="flex items-center gap-2 shrink-0">
        <Button size="sm" variant="outline" onClick={onRefresh}>
          <RefreshCw className="size-3.5" />
          {t("actions.refresh")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:text-destructive hover:bg-destructive/10"
          onClick={onReset}
        >
          <Trash2 className="size-3.5" />
          {t("monitor.resetSlowLog")}
        </Button>
      </div>

      {/* 表格 */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-border/70 bg-card shadow-2xs">
        {entries.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-[13px]">
            {t("monitor.noSlowLog")}
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-muted/50 border-b border-border/60">
              <tr className="text-muted-foreground">
                <th className="text-left px-3 py-2 font-medium w-16">ID</th>
                <th className="text-left px-3 py-2 font-medium w-40">
                  {t("monitor.timestamp")}
                </th>
                <th className="text-right px-3 py-2 font-medium w-28">
                  {t("monitor.duration")}
                </th>
                <th className="text-left px-3 py-2 font-medium">
                  {t("monitor.command")}
                </th>
                <th className="text-left px-3 py-2 font-medium w-36">
                  {t("monitor.clientAddr")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {entries.map((entry) => (
                <tr
                  key={entry.id}
                  className="hover:bg-accent/50 transition-colors"
                >
                  <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                    {entry.id}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                    {new Date(entry.timestamp * 1000).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-[#B25000] dark:text-[#FF9F0A]">
                    {entry.duration_us.toLocaleString()}μs
                  </td>
                  <td
                    className="px-3 py-2 font-mono text-foreground truncate max-w-[360px] select-text"
                    title={entry.command}
                  >
                    {entry.command}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                    {entry.client_addr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
