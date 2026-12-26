"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { ShieldCheck, ShieldX } from "lucide-react";
import type { SshTofuRequest } from "@/lib/tauri-api";

interface SshTofuDialogProps {
  request: SshTofuRequest | null;
  onAccept: () => Promise<void>;
  onReject: () => Promise<void>;
  onDismiss: () => void;
}

/**
 * SSH 首次连接 Trust on First Use 确认弹窗
 *
 * 显示服务器 host:port 与 OpenSSH 风格的 SHA256 指纹，
 * 用户选择「信任并保存」后写入 known_hosts；选择「拒绝」则连接失败。
 */
export function SshTofuDialog({
  request,
  onAccept,
  onReject,
  onDismiss,
}: SshTofuDialogProps) {
  const { t } = useTranslation();
  const isOpen = request !== null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onDismiss()}>
      <DialogContent className="sm:max-w-[440px] gap-4 p-5">
        <DialogHeader className="flex-row items-start gap-3 text-left sm:text-left">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/12 text-primary ring-1 ring-primary/20">
            <ShieldCheck className="size-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <DialogTitle className="text-[15px] font-semibold">
              {t("connection.sshHostKeyTitle")}
            </DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed">
              {t("connection.sshHostKeyDescription", {
                host: request?.host ?? "",
                port: request?.port ?? 0,
              })}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-[10px] border border-border/70 bg-muted/55 p-3 dark:bg-white/[0.04]">
            <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {t("connection.sshHostKeyFingerprint")}
            </p>
            <code className="block break-all font-mono text-xs leading-relaxed text-foreground select-text">
              {request?.fingerprint ?? ""}
            </code>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("connection.sshHostKeyHint")}
          </p>
        </div>

        <DialogFooter className="pt-1">
          <Button variant="outline" onClick={onReject}>
            <ShieldX className="size-3.5" />
            {t("connection.sshHostKeyReject")}
          </Button>
          <Button onClick={onAccept}>
            <ShieldCheck className="size-3.5" />
            {t("connection.sshHostKeyTrust")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
