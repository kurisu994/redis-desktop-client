"use client";

import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAppStore } from "@/stores/app-store";
import { useConnectionStore } from "@/stores/connection-store";
import { useBrowserStore } from "@/stores/browser-store";
import { useCliStore } from "@/stores/cli-store";
import { usePubSubStore } from "@/stores/pubsub-store";
import { useMonitorStore } from "@/stores/monitor-store";
import {
  connectRedis,
  disconnectRedis,
  reconnectRedis,
  translateIpcError,
} from "@/lib/tauri-api";

/**
 * 统一调度连接、重连与断开及跨 Store 清理，避免多个组件重复实现或在 Store 间直接互调。
 */
export function useConnectionActions() {
  const { t } = useTranslation();

  /** 首次建立连接 */
  const connect = useCallback(
    async (id: string) => {
      const { setConnectionStatus, setConnectionError, setActiveConnection } =
        useConnectionStore.getState();
      setConnectionStatus(id, "connecting");
      setConnectionError(id, null);
      try {
        await connectRedis(id);
        setConnectionStatus(id, "connected");
        setConnectionError(id, null);
        setActiveConnection(id);
        useBrowserStore.getState().setConnectionId(id);
      } catch (err) {
        const errorText = translateIpcError(err, t);
        setConnectionStatus(id, "disconnected");
        setConnectionError(id, errorText);
        toast.error(t("connection.testFailed"), {
          description: errorText,
        });
      }
    },
    [t],
  );

  /** 原地重新连接（保留当前 Tab、所选数据库与浏览上下文） */
  const reconnect = useCallback(
    async (id: string) => {
      const { setConnectionStatus, setConnectionError } =
        useConnectionStore.getState();
      setConnectionStatus(id, "reconnecting");
      setConnectionError(id, null);
      try {
        await reconnectRedis(id);
        setConnectionStatus(id, "connected");
        setConnectionError(id, null);
        toast.success(t("connection.reconnectSuccess"));
      } catch (err) {
        const errorText = translateIpcError(err, t);
        setConnectionStatus(id, "lost");
        setConnectionError(id, errorText);
        toast.error(t("connection.reconnectFailed"), {
          description: errorText,
        });
      }
    },
    [t],
  );

  /** 主动断开连接并清理该会话相关的前端状态 */
  const disconnect = useCallback(async (id: string) => {
    const { activeConnectionId, setConnectionStatus, setConnectionError } =
      useConnectionStore.getState();
    try {
      await disconnectRedis(id);
    } catch {
      // 后端会话可能已清理，兜底完成前端状态复位
    }
    setConnectionStatus(id, "disconnected");
    setConnectionError(id, null);

    const browserState = useBrowserStore.getState();
    const isCurrentWorkspace =
      activeConnectionId === id || browserState.connectionId === id;

    useCliStore.getState().removeTabsByConnection(id);

    if (isCurrentWorkspace) {
      browserState.resetBrowser();
      useAppStore.getState().closeAllClosableTabs();
      usePubSubStore.getState().resetPubSub();
      useMonitorStore.getState().resetMonitor();
    }
  }, []);

  return { connect, reconnect, disconnect };
}
