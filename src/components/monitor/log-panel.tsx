"use client";

import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useRef, useEffect } from "react";
import type { LogEntry } from "@/stores/monitor-store";
import { Play, Square, Trash2 } from "lucide-react";

/** 日志面板 — 展示 Redis MONITOR 实时命令流 */
export function LogPanel({
  entries,
  monitoring,
  onStart,
  onStop,
  onClear,
}: {
  entries: LogEntry[];
  monitoring: boolean;
  onStart: () => void;
  onStop: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries]);

  return (
    <div className="flex flex-col h-full gap-2.5">
      {/* 工具栏 */}
      <div className="flex items-center gap-2 shrink-0">
        {monitoring ? (
          <Button
            size="sm"
            variant="outline"
            onClick={onStop}
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
          >
            <Square className="size-3 fill-current" />
            {t("monitor.stopLog")}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={onStart}>
            <Play className="size-3 text-[#248A3D] dark:text-[#30D158] fill-current" />
            {t("monitor.startLog")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={onClear}
          disabled={entries.length === 0}
        >
          <Trash2 className="size-3.5" />
          {t("monitor.clearLog")}
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground ml-auto">
          {t("monitor.logCount", { count: entries.length })}
        </span>
      </div>

      {/* 日志列表 */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-border/70 bg-card shadow-2xs font-mono text-xs"
      >
        {entries.length === 0 ? (
          <div className="flex items-center justify-center h-full font-sans text-[13px] text-muted-foreground">
            {monitoring ? t("monitor.waitingLog") : t("monitor.noLog")}
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {entries.map((entry, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2.5 px-3 py-1.5 leading-5 hover:bg-accent/40 transition-colors"
              >
                <span className="text-muted-foreground tabular-nums shrink-0 select-none">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
                <span className="text-foreground break-all select-text">
                  {entry.message}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
