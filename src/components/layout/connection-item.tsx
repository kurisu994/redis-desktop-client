"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/stores/app-store";
import {
  isSessionOpen,
  useConnectionStore,
  type ConnectionConfig,
} from "@/stores/connection-store";
import { useBrowserStore, type DbSize } from "@/stores/browser-store";
import { useConnectionActions } from "@/hooks/use-connection-actions";
import {
  deleteConnection as deleteConnectionApi,
  duplicateConnection,
  listConnections,
  getDbInfo,
} from "@/lib/tauri-api";
import type { DragProps } from "@/hooks/use-connection-drag";

/** 右键菜单项 */
function ContextMenuItem({
  children,
  onClick,
  danger,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      className={`w-full text-left px-3 py-1.5 text-sm transition-colors ${
        disabled
          ? "opacity-50 cursor-not-allowed text-muted-foreground"
          : danger
            ? "text-destructive hover:bg-destructive/10"
            : "text-foreground hover:bg-accent"
      }`}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {children}
    </button>
  );
}

/** 连接列表项组件 */
export function ConnectionItem({
  connection,
  dragProps,
}: {
  connection: ConnectionConfig;
  dragProps: DragProps;
}) {
  const { t } = useTranslation();
  const {
    connectionStatus,
    activeConnectionId,
    setActiveConnection,
    setConnections,
    openDialog,
  } = useConnectionStore();
  const { connect, reconnect, disconnect } = useConnectionActions();
  const {
    selectedDb,
    setSelectedDb,
    setConnectionId,
    resetBrowser,
    setDbList,
  } = useBrowserStore();
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
  }>({ visible: false, x: 0, y: 0 });
  const [dbSizes, setDbSizes] = useState<DbSize[]>([]);
  const [dbCount, setDbCount] = useState(16);
  const menuRef = useRef<HTMLDivElement>(null);

  const status = connectionStatus[connection.id] || "disconnected";
  const isActive = activeConnectionId === connection.id;
  const isConnected = status === "connected";
  const sessionOpen = isSessionOpen(status);

  /** 连接成功后加载 db 信息 */
  useEffect(() => {
    if (!isConnected) return;
    getDbInfo(connection.id)
      .then((info) => {
        setDbSizes(info.db_sizes);
        setDbCount(info.db_count);
        if (isActive) setDbList(info.db_sizes, info.db_count);
      })
      .catch(console.error);
  }, [isConnected, connection.id, isActive, setDbList]);

  /** 双击连接：未连接时发起连接，意外断线时原地重连 */
  const handleDoubleClick = useCallback(async () => {
    if (status === "disconnected") {
      await connect(connection.id);
    } else if (status === "lost") {
      await reconnect(connection.id);
    }
  }, [status, connect, reconnect, connection.id]);

  /** 关闭右键菜单 */
  useEffect(() => {
    if (!contextMenu.visible) return;
    const close = () => setContextMenu((prev) => ({ ...prev, visible: false }));
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [contextMenu.visible]);

  /** 菜单操作 */
  const menuActions = {
    connect: () => connect(connection.id),
    reconnect: () => reconnect(connection.id),
    disconnect: () => disconnect(connection.id),
    edit: () => openDialog(connection),
    duplicate: async () => {
      // 机密只在后端复制。列表里的配置已经脱敏，不能再整份 save。
      await duplicateConnection(
        connection.id,
        `${connection.name} (${t("actions.copy")})`,
      );
      setConnections(await listConnections());
    },
    delete: async () => {
      if (confirm(t("connection.deleteConfirm", { name: connection.name }))) {
        await deleteConnectionApi(connection.id);
        setConnections(await listConnections());
      }
    },
  };

  /** 连接状态圆点样式 */
  const statusDotClass =
    status === "connected"
      ? "bg-green-500"
      : status === "connecting" || status === "reconnecting"
        ? "bg-yellow-500 animate-pulse"
        : status === "lost"
          ? "bg-red-500"
          : "bg-muted-foreground/30";

  return (
    <>
      {/* 可拖拽的连接按钮 */}
      <div
        className={`relative ${dragProps.isDragOver && dragProps.dragOverPosition === "above" ? "before:absolute before:top-0 before:left-0 before:right-0 before:h-0.5 before:bg-primary before:rounded-full" : ""} ${dragProps.isDragOver && dragProps.dragOverPosition === "below" ? "after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-primary after:rounded-full" : ""}`}
        draggable
        onDragStart={(e) => dragProps.onDragStart(e, connection.id)}
        onDragOver={(e) => dragProps.onDragOver(e, connection.id)}
        onDragEnd={dragProps.onDragEnd}
        onDrop={(e) => dragProps.onDrop(e, connection.id)}
      >
        <button
          className={`flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-sm transition-colors ${isActive ? "bg-primary/10 text-primary" : "hover:bg-accent"}`}
          onClick={() => setActiveConnection(connection.id)}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu({ visible: true, x: e.clientX, y: e.clientY });
          }}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
          <span className="truncate flex-1 text-left">
            {connection.name || `${connection.host}:${connection.port}`}
          </span>
          {connection.name && (
            <span className="text-muted-foreground text-xs shrink-0">
              {connection.host}:{connection.port}
            </span>
          )}
        </button>
      </div>

      {/* 已打开会话时保持显示 db 子列表（含重连中与断线态，避免列表闪烁） */}
      {sessionOpen && (
        <div className="ml-5 mt-0.5 space-y-0.5">
          {Array.from({ length: Math.min(dbCount, 16) }, (_, i) => {
            const size = dbSizes.find((d) => d.db === i)?.size ?? 0;
            const isSelectedDb = isActive && selectedDb === i;
            return (
              <button
                key={i}
                className={`px-2 py-1 rounded-md text-xs cursor-pointer flex justify-between items-center w-full transition-colors ${isSelectedDb ? "bg-primary/10 text-primary" : "hover:bg-accent text-muted-foreground"}`}
                onClick={() => {
                  // 如果点击的是当前已选中的同一个 db，不做任何操作
                  if (isActive && selectedDb === i) return;
                  setActiveConnection(connection.id);
                  setConnectionId(connection.id);
                  setSelectedDb(i);
                  resetBrowser();
                  useAppStore.getState().activateTab("browser");
                }}
              >
                <span>db{i}</span>
                <span className="opacity-60">{size}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 右键菜单 */}
      {contextMenu.visible && (
        <div
          ref={menuRef}
          className="fixed z-50 min-w-[160px] bg-popover border rounded-lg shadow-lg py-1"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {!sessionOpen ? (
            <ContextMenuItem
              onClick={menuActions.connect}
              disabled={status === "connecting"}
            >
              {t("connection.connect")}
            </ContextMenuItem>
          ) : (
            <>
              <ContextMenuItem
                onClick={menuActions.reconnect}
                disabled={status === "reconnecting"}
              >
                {status === "reconnecting"
                  ? t("connection.reconnecting")
                  : t("connection.reconnect")}
              </ContextMenuItem>
              <ContextMenuItem onClick={menuActions.disconnect}>
                {t("connection.disconnect")}
              </ContextMenuItem>
            </>
          )}
          <div className="h-px bg-border my-1" />
          <ContextMenuItem onClick={menuActions.edit}>
            {t("actions.edit")}
          </ContextMenuItem>
          <ContextMenuItem onClick={menuActions.duplicate}>
            {t("connection.duplicate")}
          </ContextMenuItem>
          <div className="h-px bg-border my-1" />
          <ContextMenuItem onClick={menuActions.delete} danger>
            {t("actions.delete")}
          </ContextMenuItem>
        </div>
      )}
    </>
  );
}
