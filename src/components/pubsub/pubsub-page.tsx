"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Radio, Search, Send, Trash2, X } from "lucide-react";
import { usePubSubStore } from "@/stores/pubsub-store";
import { useConnectionStore } from "@/stores/connection-store";
import type { PubSubMessage } from "@/lib/tauri-api";
import {
  subscribeChannels,
  unsubscribeChannels,
  publishMessage,
} from "@/lib/tauri-api";
import { MessageList } from "./message-list";

/** Pub/Sub 主页面 */
export function PubSubPage() {
  const { t } = useTranslation();
  const { activeConnectionId } = useConnectionStore();
  const {
    subscribedChannels,
    messages,
    paused,
    filterKeyword,
    addChannel,
    removeChannel,
    clearMessages,
    setPaused,
    setFilterKeyword,
    resetPubSub,
  } = usePubSubStore();

  const [channelInput, setChannelInput] = useState("");
  const [publishChannel, setPublishChannel] = useState("");
  const [publishContent, setPublishContent] = useState("");

  // 连接变化时重置并取消旧订阅
  useEffect(() => {
    resetPubSub();
    return () => {
      if (activeConnectionId) {
        unsubscribeChannels(activeConnectionId).catch(() => {});
      }
    };
  }, [activeConnectionId, resetPubSub]);

  // 注册 Tauri Event 监听（仅 Tauri 环境）
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let mounted = true;

    const setup = async () => {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        const { listen } = await import("@tauri-apps/api/event");
        const handler = await listen<PubSubMessage>(
          "redis://pubsub",
          (event) => {
            if (!usePubSubStore.getState().paused) {
              usePubSubStore.getState().addMessage(event.payload);
            }
          },
        );
        if (mounted) {
          unlisten = handler;
        } else {
          handler();
        }
      }
    };
    setup();

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  /** 订阅频道 */
  const handleSubscribe = useCallback(async () => {
    if (!channelInput.trim() || !activeConnectionId) return;
    try {
      await subscribeChannels(activeConnectionId, [channelInput.trim()]);
      addChannel(channelInput.trim());
      setChannelInput("");
      toast.success(
        t("pubsub.subscribeSuccess", { channel: channelInput.trim() }),
      );
    } catch (err) {
      toast.error(String(err));
    }
  }, [channelInput, activeConnectionId, addChannel, t]);

  /** 发布消息 */
  const handlePublish = useCallback(async () => {
    if (!publishChannel.trim() || !publishContent.trim() || !activeConnectionId)
      return;
    try {
      const result = await publishMessage(
        activeConnectionId,
        publishChannel.trim(),
        publishContent.trim(),
      );
      toast.success(
        t("pubsub.publishSuccess", { receivers: result.receivers }),
      );
      setPublishContent("");
    } catch (err) {
      toast.error(String(err));
    }
  }, [publishChannel, publishContent, activeConnectionId, t]);

  return (
    <div className="flex flex-col h-full w-full p-4 gap-3 overflow-hidden bg-muted/20">
      {/* 订阅与发布分组工具卡片 */}
      <div className="rounded-xl border border-border/70 bg-card shadow-2xs divide-y divide-border/60 overflow-hidden shrink-0">
        {/* 订阅管理 */}
        <div className="flex items-center gap-2 px-3 py-2">
          <Input
            placeholder={t("pubsub.channelPlaceholder")}
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubscribe()}
            className="max-w-xs font-mono"
          />
          <Button size="default" onClick={handleSubscribe}>
            <Radio className="size-3.5" />
            {t("pubsub.subscribe")}
          </Button>
          <div className="flex-1" />
          <Button
            size="default"
            variant="outline"
            className="h-7 gap-1.5 px-2.5 text-xs"
            onClick={() => setPaused(!paused)}
          >
            <span
              className={`size-2 rounded-full shrink-0 ${
                paused ? "bg-[#FF9500]" : "bg-[#34C759]"
              }`}
            />
            <span>{paused ? t("monitor.resume") : t("monitor.pause")}</span>
          </Button>
          <Button
            size="default"
            variant="outline"
            className="h-7 gap-1.5 px-2.5 text-xs"
            onClick={clearMessages}
          >
            <Trash2 className="size-3.5" />
            {t("pubsub.clearMessages")}
          </Button>
        </div>

        {/* 已订阅频道标签 */}
        {subscribedChannels.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap px-3 py-2 bg-muted/25">
            <span className="text-[11px] font-medium text-muted-foreground mr-0.5">
              {t("pubsub.subscribedChannels")}:
            </span>
            {subscribedChannels.map((ch) => (
              <Badge
                key={ch}
                variant="secondary"
                className="h-5 gap-1 pl-2 pr-1 py-0 font-mono text-[11px] border border-border/60 bg-background/85 text-foreground"
              >
                <span>{ch}</span>
                <button
                  type="button"
                  onClick={() => removeChannel(ch)}
                  aria-label={`${t("actions.close")} ${ch}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted-foreground/20 transition-colors"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            ))}
          </div>
        )}

        {/* 发布消息 */}
        <div className="flex items-center gap-2 px-3 py-2">
          <Input
            placeholder={t("pubsub.publishChannelPlaceholder")}
            value={publishChannel}
            onChange={(e) => setPublishChannel(e.target.value)}
            className="max-w-xs font-mono"
          />
          <Input
            placeholder={t("pubsub.messagePlaceholder")}
            value={publishContent}
            onChange={(e) => setPublishContent(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handlePublish()}
            className="flex-1"
          />
          <Button size="default" variant="secondary" onClick={handlePublish}>
            <Send className="size-3.5" />
            {t("pubsub.publish")}
          </Button>
        </div>
      </div>

      {/* 过滤（macOS Search Field 内凹圆角样式） */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground/75" />
          <Input
            placeholder={t("pubsub.filterPlaceholder")}
            value={filterKeyword}
            onChange={(e) => setFilterKeyword(e.target.value)}
            className="h-7 rounded-full pl-8 pr-7 bg-black/[0.04] dark:bg-white/[0.06] border-border/60 shadow-inner text-xs placeholder:text-muted-foreground/75 focus-visible:bg-background"
          />
          {filterKeyword && (
            <button
              type="button"
              onClick={() => setFilterKeyword("")}
              aria-label={t("actions.close")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </div>

      {/* 消息列表 */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-border/70 bg-card/50 shadow-2xs">
        <MessageList messages={messages} filterKeyword={filterKeyword} />
      </div>
    </div>
  );
}
