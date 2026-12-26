"use client";

import { useTranslation } from "react-i18next";
import { RefreshCw, Unplug, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConnectionStore } from "@/stores/connection-store";
import { useConnectionActions } from "@/hooks/use-connection-actions";

/**
 * 顶部连接异常横幅 — 在当前活跃连接处于重连中或断线状态时展示，
 * 让用户保留现有工作区上下文的前提下直接一键重连或断开。
 */
export function ConnectionBanner() {
  const { t } = useTranslation();
  const activeConnectionId = useConnectionStore((s) => s.activeConnectionId);
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);
  const connectionErrors = useConnectionStore((s) => s.connectionErrors);
  const { reconnect, disconnect } = useConnectionActions();

  if (!activeConnectionId) return null;

  const status = connectionStatus[activeConnectionId];
  if (status !== "reconnecting" && status !== "lost") {
    return null;
  }

  const errorMessage = connectionErrors[activeConnectionId];
  const isReconnecting = status === "reconnecting";

  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 px-3 py-1.5 border-b text-xs shrink-0 ${
        isReconnecting
          ? "bg-amber-500/8 dark:bg-amber-500/12 border-amber-500/20 text-amber-700 dark:text-amber-300"
          : "bg-destructive/8 dark:bg-destructive/12 border-destructive/20 text-destructive"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isReconnecting ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : (
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate font-medium">
          {isReconnecting
            ? t("connection.reconnectingBanner")
            : t("connection.lostBanner")}
        </span>
        {!isReconnecting && errorMessage && (
          <span className="truncate opacity-75 hidden sm:inline">
            ({errorMessage})
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!isReconnecting && (
          <Button
            size="sm"
            variant="destructive"
            className="h-6 px-2 text-xs rounded-[5px]"
            onClick={() => reconnect(activeConnectionId)}
          >
            <RefreshCw className="w-3 h-3" />
            {t("connection.reconnect")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs rounded-[5px]"
          onClick={() => disconnect(activeConnectionId)}
        >
          <Unplug className="w-3 h-3" />
          {t("connection.disconnect")}
        </Button>
      </div>
    </div>
  );
}
