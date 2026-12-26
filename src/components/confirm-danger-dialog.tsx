"use client";

import { useState, useCallback } from "react";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Loader2 } from "lucide-react";

interface ConfirmDangerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** 确认后执行的操作 */
  onConfirm: () => void | Promise<void>;
  /** 对话框标题 */
  title: string;
  /** 提示信息 */
  message: ReactNode;
  /** 需要用户输入的确认文本（可选，不传则直接点击确认即可） */
  confirmText?: string;
}

/** 危险操作确认对话框 — 用户需输入确认文本才能执行 */
export function ConfirmDangerDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText,
}: ConfirmDangerDialogProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const isMatch = confirmText ? input === confirmText : true;

  const handleConfirm = useCallback(async () => {
    if (!isMatch) return;
    setLoading(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      console.error("操作失败:", err);
    } finally {
      setLoading(false);
      if (confirmText) setInput("");
    }
  }, [isMatch, onConfirm, onClose, confirmText]);

  const handleClose = () => {
    setInput("");
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[360px] p-5" showCloseButton={false}>
        <DialogHeader className="items-center gap-2.5 text-center sm:text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-destructive/12 text-destructive ring-1 ring-destructive/20">
            <AlertTriangle className="size-5" />
          </div>
          <DialogTitle className="text-center text-[15px] font-semibold">
            {title}
          </DialogTitle>
          <div className="text-center text-[13px] leading-relaxed text-muted-foreground">
            {message}
          </div>
        </DialogHeader>
        {confirmText && (
          <div className="space-y-2 text-center">
            <p className="text-xs text-muted-foreground">
              {t("confirm.typeToConfirm", { text: confirmText })}
            </p>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={confirmText}
              className={
                input && !isMatch
                  ? "border-destructive text-center"
                  : "text-center"
              }
            />
          </div>
        )}
        <DialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:justify-stretch">
          <Button variant="outline" onClick={handleClose} className="w-full">
            {t("actions.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={loading || !isMatch}
            className="w-full"
          >
            {loading && <Loader2 className="size-3.5 animate-spin" />}
            {t("actions.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
