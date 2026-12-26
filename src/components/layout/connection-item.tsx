"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useState } from "react";
import { Copy, Pencil, Plug, RefreshCw, Trash2, Unplug } from "lucide-react";
import { useAppStore } from "@/stores/app-store";
import {
  isSessionOpen,
  useConnectionStore,
  type ConnectionConfig,
} from "@/stores/connection-store";
import { useBrowserStore, type DbSize } from "@/stores/browser-store";
import { useConnectionActions } from "@/hooks/use-connection-actions";
import { ConfirmDangerDialog } from "@/components/confirm-danger-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  deleteConnection as deleteConnectionApi,
  duplicateConnection,
  listConnections,
  getDbInfo,
} from "@/lib/tauri-api";
import type { DragProps } from "@/hooks/use-connection-drag";

/** Source List 连接列表项组件 */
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
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [dbSizes, setDbSizes] = useState<DbSize[]>([]);
  const [dbCount, setDbCount] = useState(16);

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
      .catch((err) => {
        console.warn("[连接] 获取数据库信息失败:", err);
      });
  }, [isConnected, connection.id, isActive, setDbList]);

  /** 双击连接：未连接时发起连接，意外断线时原地重连 */
  const handleDoubleClick = useCallback(async () => {
    if (status === "disconnected") {
      await connect(connection.id);
    } else if (status === "lost") {
      await reconnect(connection.id);
    }
  }, [status, connect, reconnect, connection.id]);

  /** 复制连接（由后端复制机密，不回传脱敏配置） */
  const handleDuplicate = useCallback(async () => {
    await duplicateConnection(
      connection.id,
      `${connection.name} (${t("actions.copy")})`,
    );
    setConnections(await listConnections());
  }, [connection.id, connection.name, setConnections, t]);

  /** 确认删除连接 */
  const handleDeleteConfirm = useCallback(async () => {
    await deleteConnectionApi(connection.id);
    setConnections(await listConnections());
  }, [connection.id, setConnections]);

  /** 连接状态圆点（Apple 语义色） */
  const statusDotClass =
    status === "connected"
      ? "bg-[#34C759]"
      : status === "connecting" || status === "reconnecting"
        ? "bg-[#FF9500] animate-pulse"
        : status === "lost"
          ? "bg-[#FF3B30]"
          : "bg-muted-foreground/30";

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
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
              type="button"
              className={`flex items-center gap-2 w-full rounded-[6px] px-2 py-1 text-[13px] transition-colors ${isActive ? "bg-primary/14 text-primary font-medium" : "text-foreground/90 hover:bg-accent/80"}`}
              onClick={() => setActiveConnection(connection.id)}
              onDoubleClick={handleDoubleClick}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`}
              />
              <span
                className={`truncate flex-1 text-left ${!connection.name ? "tabular-nums" : ""}`}
              >
                {connection.name || `${connection.host}:${connection.port}`}
              </span>
              {connection.name && (
                <span className="text-[11px] opacity-65 tabular-nums shrink-0">
                  {connection.host}:{connection.port}
                </span>
              )}
            </button>
          </div>
        </ContextMenuTrigger>

        <ContextMenuContent>
          {!sessionOpen ? (
            <ContextMenuItem
              onSelect={() => connect(connection.id)}
              disabled={status === "connecting"}
            >
              <Plug />
              {t("connection.connect")}
            </ContextMenuItem>
          ) : (
            <>
              <ContextMenuItem
                onSelect={() => reconnect(connection.id)}
                disabled={status === "reconnecting"}
              >
                <RefreshCw />
                {status === "reconnecting"
                  ? t("connection.reconnecting")
                  : t("connection.reconnect")}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => disconnect(connection.id)}>
                <Unplug />
                {t("connection.disconnect")}
              </ContextMenuItem>
            </>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => openDialog(connection)}>
            <Pencil />
            {t("actions.edit")}
          </ContextMenuItem>
          <ContextMenuItem onSelect={handleDuplicate}>
            <Copy />
            {t("connection.duplicate")}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            variant="destructive"
            onSelect={() => setShowDeleteConfirm(true)}
          >
            <Trash2 />
            {t("actions.delete")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {/* 已打开会话时保持显示 db 子列表（含重连中与断线态，避免列表闪烁） */}
      {sessionOpen && (
        <div className="ml-4 mt-0.5 space-y-0.5">
          {Array.from({ length: Math.min(dbCount, 16) }, (_, i) => {
            const size = dbSizes.find((d) => d.db === i)?.size ?? 0;
            const isSelectedDb = isActive && selectedDb === i;
            return (
              <button
                key={i}
                type="button"
                className={`px-2 py-0.5 rounded-[5px] text-xs cursor-pointer flex justify-between items-center w-full transition-colors ${isSelectedDb ? "bg-primary/14 text-primary font-medium" : "hover:bg-accent/80 text-muted-foreground hover:text-foreground"}`}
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
                <span className="text-[11px] tabular-nums opacity-65">
                  {size}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 删除连接危险操作确认弹窗 */}
      <ConfirmDangerDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteConfirm}
        title={t("connection.deleteConfirmTitle")}
        message={t("connection.deleteConfirm", {
          name: connection.name || `${connection.host}:${connection.port}`,
        })}
      />
    </>
  );
}
