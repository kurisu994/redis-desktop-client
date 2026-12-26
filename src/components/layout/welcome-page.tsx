"use client";

import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useConnectionStore } from "@/stores/connection-store";
import { Database, Plus } from "lucide-react";

/** 空状态欢迎页 — 无已打开连接时展示 */
export function WelcomePage() {
  const { t } = useTranslation();
  const openDialog = useConnectionStore((s) => s.openDialog);

  return (
    <div className="flex flex-col items-center justify-center flex-1 h-full px-6 text-center select-none">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/15 flex items-center justify-center">
        <Database className="w-7 h-7 text-primary" strokeWidth={1.6} />
      </div>
      <h1 className="text-lg font-semibold tracking-tight mt-5">
        {t("app.welcome")}
      </h1>
      <p className="text-[13px] text-muted-foreground mt-1.5 max-w-sm leading-relaxed">
        {t("app.welcomeDesc")}
      </p>
      <Button className="mt-5" onClick={() => openDialog()}>
        <Plus size={15} />
        {t("connection.new")}
      </Button>
    </div>
  );
}
