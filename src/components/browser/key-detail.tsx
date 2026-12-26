"use client";

import { useTranslation } from "react-i18next";
import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { KeyInfo } from "@/stores/browser-store";
import { useBrowserStore } from "@/stores/browser-store";
import { deleteKeys, setKeyTtl, copyKey, renameKey } from "@/lib/tauri-api";
import {
  Clock,
  Trash2,
  MoreVertical,
  Copy,
  Pencil,
  Star,
  Loader2,
} from "lucide-react";
import { TtlDialog } from "./ttl-dialog";
import { ConfirmDangerDialog } from "@/components/confirm-danger-dialog";
import { toast } from "sonner";

/** 类型标签语义配色（适配亮暗双主题） */
const TYPE_BADGE: Record<string, string> = {
  string: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
  hash: "text-blue-600 dark:text-blue-400 bg-blue-500/10",
  list: "text-orange-600 dark:text-orange-400 bg-orange-500/10",
  set: "text-purple-600 dark:text-purple-400 bg-purple-500/10",
  zset: "text-red-600 dark:text-red-400 bg-red-500/10",
  stream: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10",
  rejson: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
};

const TYPE_DOT: Record<string, string> = {
  string: "bg-emerald-500",
  hash: "bg-blue-500",
  list: "bg-orange-500",
  set: "bg-purple-500",
  zset: "bg-red-500",
  stream: "bg-cyan-500",
  rejson: "bg-amber-500",
};

interface KeyDetailProps {
  keyName: string;
  keyInfo: KeyInfo;
  onDeleted: (key: string, deletedCount: number) => void;
  onRenamed: (oldKey: string, newKey: string) => void;
  onCopied: (key: string, keyType: string) => void;
  onRefresh: () => void;
}

/** Key 详情头部 — Key 名 + 类型标签 + TTL + 操作按钮 */
export function KeyDetail({
  keyName,
  keyInfo,
  onDeleted,
  onRenamed,
  onCopied,
  onRefresh,
}: KeyDetailProps) {
  const { t } = useTranslation();
  const { connectionId, selectedDb } = useBrowserStore();
  const favorites = useBrowserStore((s) => s.favorites);
  const toggleFavorite = useBrowserStore((s) => s.toggleFavorite);
  const isFavorite = favorites.has(keyName);
  const [showTtl, setShowTtl] = useState(false);
  const [showCopyDialog, setShowCopyDialog] = useState(false);
  const [copyDestKey, setCopyDestKey] = useState("");
  const [copying, setCopying] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showRenameConfirm, setShowRenameConfirm] = useState(false);
  const [pendingRenameName, setPendingRenameName] = useState("");

  /** 实时倒计时：基于 keyInfo.ttl 记录加载时刻，每秒递减 */
  const ttlLoadedAtRef = useRef(0);
  const [remainingTtl, setRemainingTtl] = useState(() => {
    if (keyInfo.ttl < 0) return -1;
    return keyInfo.ttl;
  });

  // keyInfo 变化时重置加载时刻
  useEffect(() => {
    ttlLoadedAtRef.current = Date.now();
  }, [keyInfo.ttl]);

  useEffect(() => {
    if (keyInfo.ttl < 0) return;
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - ttlLoadedAtRef.current) / 1000);
      const remaining = keyInfo.ttl - elapsed;
      if (remaining <= 0) {
        setRemainingTtl(0);
        clearInterval(timer);
        // TTL 到期，标记 key 已过期
        useBrowserStore.getState().setKeyInfo(null);
        useBrowserStore.getState().setKeyExpired(true);
        return;
      }
      setRemainingTtl(remaining);
    }, 1000);
    return () => clearInterval(timer);
  }, [keyInfo.ttl]);

  /** 格式化 TTL 为友好时间 */
  const formatTtl = useCallback((seconds: number) => {
    if (seconds < 0) return "TTL";
    if (seconds === 0) return "0s";
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m${seconds % 60}s`;
    if (seconds < 86400) {
      const h = Math.floor(seconds / 3600);
      const m = Math.floor((seconds % 3600) / 60);
      return `${h}h${m}m`;
    }
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    return `${d}d${h}h`;
  }, []);

  /** 删除 Key */
  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  /** 确认删除 Key */
  const handleConfirmDelete = async () => {
    if (!connectionId) return;
    const deletedCount = await deleteKeys(connectionId, selectedDb, [keyName]);
    onDeleted(keyName, deletedCount);
  };

  /** 打开复制 Key 对话框 */
  const handleOpenCopyDialog = () => {
    setCopyDestKey(`${keyName}:copy`);
    setShowCopyDialog(true);
  };

  /** 确认复制 Key */
  const handleConfirmCopy = async () => {
    if (!connectionId) return;
    const dst = copyDestKey.trim();
    if (!dst) return;
    setCopying(true);
    try {
      await copyKey(connectionId, selectedDb, keyName, dst);
      setShowCopyDialog(false);
      onCopied(dst, keyInfo.key_type);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setCopying(false);
    }
  };

  /** 请求重命名：弹出覆盖确认（Redis RENAME 会覆盖已存在目标键） */
  const handleRenameRequest = () => {
    if (!connectionId || !newName.trim()) return;
    const trimmedName = newName.trim();
    if (trimmedName === keyName) {
      setRenaming(false);
      return;
    }
    setPendingRenameName(trimmedName);
    setShowRenameConfirm(true);
  };

  /** 确认后执行重命名 */
  const handleConfirmRename = async () => {
    if (!connectionId || !pendingRenameName) return;
    try {
      await renameKey(connectionId, selectedDb, keyName, pendingRenameName);
      setRenaming(false);
      setShowRenameConfirm(false);
      onRenamed(keyName, pendingRenameName);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      toast.error(`${t("keyDetail.renameFailed")}: ${message}`);
      throw err;
    }
  };

  /** 格式化字节大小 */
  const formatSize = (bytes: number) => {
    if (bytes < 0) return "N/A";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <>
      <div className="px-4 py-3 border-b border-border/70">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {/* Key 名称 */}
            {renaming ? (
              <div className="flex items-center gap-2">
                <Input
                  className="text-[15px] font-semibold font-mono tracking-tight h-7 flex-1"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRenameRequest();
                    if (e.key === "Escape") setRenaming(false);
                  }}
                  autoFocus
                />
                <Button size="sm" onClick={handleRenameRequest}>
                  {t("actions.confirm")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setRenaming(false)}
                >
                  {t("actions.cancel")}
                </Button>
              </div>
            ) : (
              <h2 className="text-[15px] font-semibold font-mono tracking-tight break-all">
                {keyName}
              </h2>
            )}

            {/* 元信息标签 */}
            <div className="flex items-center gap-3 mt-2 text-xs tabular-nums flex-wrap">
              {/* 类型 */}
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] font-mono text-[11px] font-medium ${
                  TYPE_BADGE[keyInfo.key_type] ||
                  "text-muted-foreground bg-muted"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${TYPE_DOT[keyInfo.key_type] || "bg-muted-foreground"}`}
                />
                {keyInfo.key_type.toUpperCase()}
              </span>

              {/* 大小 */}
              <span className="text-muted-foreground font-mono">
                {t("keyDetail.size")}: {formatSize(keyInfo.size)}
              </span>

              {/* 长度 */}
              <span className="text-muted-foreground font-mono">
                {t("keyDetail.length")}: {keyInfo.length}
              </span>

              {/* 编码 */}
              <span className="text-muted-foreground font-mono">
                {t("keyDetail.encoding")}: {keyInfo.encoding}
              </span>
            </div>
          </div>

          {/* 操作按钮 */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => toggleFavorite(keyName)}
              title={
                isFavorite
                  ? t("keyDetail.removeFavorite")
                  : t("keyDetail.addFavorite")
              }
              aria-label={
                isFavorite
                  ? t("keyDetail.removeFavorite")
                  : t("keyDetail.addFavorite")
              }
              className="h-7 w-7"
            >
              <Star
                className={`w-3.5 h-3.5 ${isFavorite ? "fill-amber-500 text-amber-500" : ""}`}
              />
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowTtl(true)}
              className="h-7 px-2.5 text-xs tabular-nums"
            >
              <Clock className="w-3.5 h-3.5" />
              <span
                className={
                  remainingTtl >= 0
                    ? "text-amber-600 dark:text-amber-400 font-semibold tabular-nums"
                    : "tabular-nums"
                }
              >
                {formatTtl(remainingTtl)}
              </span>
            </Button>
            <Button
              variant="outline"
              className="h-7 px-2.5 text-xs text-destructive hover:text-destructive"
              onClick={handleDelete}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t("actions.delete")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="outline" className="h-7 w-7">
                  <MoreVertical className="w-3.5 h-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[140px]">
                <DropdownMenuItem
                  onSelect={() => {
                    setNewName(keyName);
                    setRenaming(true);
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t("keyDetail.renameKey")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleOpenCopyDialog}>
                  <Copy className="w-3.5 h-3.5" />
                  {t("keyDetail.copyKey")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* TTL 对话框 */}
      {showTtl && (
        <TtlDialog
          isOpen={showTtl}
          currentTtl={keyInfo.ttl}
          onClose={() => setShowTtl(false)}
          onSave={async (ttl) => {
            if (connectionId) {
              await setKeyTtl(connectionId, selectedDb, keyName, ttl);
              onRefresh();
            }
            setShowTtl(false);
          }}
        />
      )}

      {/* 复制 Key 对话框 */}
      <Dialog
        open={showCopyDialog}
        onOpenChange={(open) => !open && !copying && setShowCopyDialog(false)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("keyDetail.copyKey")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-[13px]">
                {t("keyDetail.destinationKey")}
              </Label>
              <Input
                value={copyDestKey}
                onChange={(e) => setCopyDestKey(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && copyDestKey.trim() && !copying) {
                    handleConfirmCopy();
                  }
                }}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter className="pt-1">
            <Button
              variant="outline"
              onClick={() => setShowCopyDialog(false)}
              disabled={copying}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              onClick={handleConfirmCopy}
              disabled={copying || !copyDestKey.trim()}
            >
              {copying && <Loader2 className="size-3.5 animate-spin" />}
              {t("actions.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认对话框 */}
      <ConfirmDangerDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleConfirmDelete}
        title={t("keyDetail.deleteConfirmTitle")}
        message={t("keyDetail.deleteConfirm", { key: keyName })}
      />

      {/* RENAME 覆盖确认：目标键若已存在会被 Redis 直接覆盖 */}
      <ConfirmDangerDialog
        isOpen={showRenameConfirm}
        onClose={() => {
          setShowRenameConfirm(false);
          setPendingRenameName("");
        }}
        onConfirm={handleConfirmRename}
        title={t("keyDetail.renameOverwriteTitle")}
        message={t("keyDetail.renameOverwriteMessage", {
          key: pendingRenameName,
        })}
      />
    </>
  );
}
