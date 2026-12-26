"use client";

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { Virtuoso } from "react-virtuoso";
import type { PubSubMessage } from "@/lib/tauri-api";

/** 消息实时列表 — 虚拟滚动展示 Pub/Sub 消息 */
export function MessageList({
  messages,
  filterKeyword,
}: {
  messages: PubSubMessage[];
  filterKeyword: string;
}) {
  const { t } = useTranslation();

  /** 按关键词过滤消息 */
  const filtered = useMemo(() => {
    if (!filterKeyword) return messages;
    const kw = filterKeyword.toLowerCase();
    return messages.filter(
      (m) =>
        m.channel.toLowerCase().includes(kw) ||
        m.message.toLowerCase().includes(kw),
    );
  }, [messages, filterKeyword]);

  if (filtered.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-[13px]">
        {t("pubsub.noMessages")}
      </div>
    );
  }

  return (
    <Virtuoso
      data={filtered}
      followOutput="smooth"
      itemContent={(_, msg) => (
        <div className="flex items-start gap-3 px-3.5 py-2 border-b border-border/40 text-xs leading-5 hover:bg-accent/50 transition-colors">
          <span className="text-muted-foreground shrink-0 w-[68px] font-mono text-[11px] tabular-nums select-none pt-px">
            {new Date(msg.timestamp).toLocaleTimeString()}
          </span>
          <span
            className="text-primary shrink-0 font-mono text-xs font-medium truncate max-w-44"
            title={msg.channel}
          >
            {msg.channel}
          </span>
          <span className="text-foreground text-[12.5px] leading-5 break-all select-text">
            {msg.message}
          </span>
        </div>
      )}
    />
  );
}
