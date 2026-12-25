"use client";

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useConnectionStore } from "@/stores/connection-store";
import {
  pingRedis,
  translateIpcError,
  type ConnectionStatusEvent,
} from "@/lib/tauri-api";

/** 窗口切回前台或唤醒时主动探活的节流间隔（毫秒） */
const FOCUS_PROBE_THROTTLE_MS = 5_000;

/**
 * 监听后端连接心跳状态事件，并在窗口从后台/休眠恢复可见时触发即时探活。
 */
export function useConnectionHeartbeat() {
  const { t } = useTranslation();
  const lastProbeAtRef = useRef<Record<string, number>>({});

  /** 订阅后端推送的 redis://connection-status 事件 */
  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }

    let unlisten: (() => void) | undefined;
    let active = true;

    const setup = async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const fn = await listen<ConnectionStatusEvent>(
        "redis://connection-status",
        (event) => {
          if (!active) return;
          const { id, status, error } = event.payload;
          const store = useConnectionStore.getState();
          const prevStatus = store.connectionStatus[id];
          const translatedError = error ? translateIpcError(error, t) : null;

          store.setConnectionStatus(id, status);
          if (status === "connected" || status === "disconnected") {
            store.setConnectionError(id, null);
          } else if (translatedError) {
            store.setConnectionError(id, translatedError);
          }

          // 首次进入断线态时提醒用户，避免后台慢速重试时重复刷屏
          if (status === "lost" && prevStatus !== "lost") {
            toast.error(t("connection.connectionLost"), {
              description: translatedError ?? undefined,
            });
          }
        },
      );
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    };

    setup().catch((err) => {
      console.error("监听连接状态事件失败:", err);
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [t]);

  /** 窗口恢复可见或重新聚焦时（如系统休眠唤醒），立即对活跃连接执行一次节流 PING */
  useEffect(() => {
    const triggerProbe = () => {
      if (document.visibilityState !== "visible") return;
      const { activeConnectionId, connectionStatus } =
        useConnectionStore.getState();
      if (!activeConnectionId) return;

      const status = connectionStatus[activeConnectionId];
      if (status !== "connected" && status !== "lost") return;

      const now = Date.now();
      const last = lastProbeAtRef.current[activeConnectionId] ?? 0;
      if (now - last < FOCUS_PROBE_THROTTLE_MS) return;

      lastProbeAtRef.current[activeConnectionId] = now;
      // 探测失败时后端 ping_session 会自动唤醒后台心跳重连，并通过事件推送最新状态
      pingRedis(activeConnectionId).catch(() => {});
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerProbe();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", triggerProbe);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", triggerProbe);
    };
  }, []);
}
