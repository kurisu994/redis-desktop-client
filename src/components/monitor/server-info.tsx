"use client";

import { useTranslation } from "react-i18next";
import type { ServerInfo } from "@/lib/tauri-api";

/** 关键指标卡片语义圆点颜色 */
const dotColorMap = {
  version: "bg-primary",
  uptime: "bg-[#34C759] dark:bg-[#30D158]",
  memory: "bg-[#FF9500] dark:bg-[#FF9F0A]",
  clients: "bg-[#AF52DE] dark:bg-[#BF5AF2]",
  keys: "bg-[#5856D6] dark:bg-[#5E5CE6]",
} as const;

/** 关键指标卡片组 — 展示 Redis 版本、运行时间、内存、连接数、Key 总数 */
export function InfoCards({ info }: { info: ServerInfo }) {
  const { t } = useTranslation();
  const server = info.server || {};
  const memory = info.memory || {};
  const clients = info.clients || {};
  const keyspace = info.keyspace || {};

  // 计算总 Key 数
  const totalKeys = Object.values(keyspace).reduce((sum, val) => {
    const match = val.match(/keys=(\d+)/);
    return sum + (match ? parseInt(match[1], 10) : 0);
  }, 0);

  // 运行时间格式化
  const uptimeDays = server.uptime_in_days || "0";
  const uptimeHours = Math.floor(
    (parseInt(server.uptime_in_seconds || "0", 10) % 86400) / 3600,
  );

  const cards = [
    {
      label: t("monitor.version"),
      value: server.redis_version || "-",
      tone: "version" as const,
    },
    {
      label: t("monitor.uptime"),
      value: `${uptimeDays}${t("monitor.days")} ${uptimeHours}${t("monitor.hours")}`,
      tone: "uptime" as const,
    },
    {
      label: t("monitor.usedMemory"),
      value: memory.used_memory_human || "-",
      tone: "memory" as const,
    },
    {
      label: t("monitor.clients"),
      value: clients.connected_clients || "0",
      tone: "clients" as const,
    },
    {
      label: t("monitor.totalKeys"),
      value: totalKeys.toLocaleString(),
      tone: "keys" as const,
    },
  ];

  return (
    <div className="grid grid-cols-5 gap-2.5 shrink-0">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-xl border border-border/70 bg-card px-3.5 py-2.5 shadow-2xs flex flex-col justify-between gap-1 min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground truncate">
              {card.label}
            </span>
            <span
              className={`size-1.5 rounded-full shrink-0 ${dotColorMap[card.tone]}`}
            />
          </div>
          <div
            className="text-[18px] font-semibold tracking-tight tabular-nums text-foreground truncate"
            title={card.value}
          >
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 服务器信息详情 — 按区块展示 INFO 数据 */
export function ServerInfoPanel({ info }: { info: ServerInfo }) {
  const { t } = useTranslation();

  // 展示顺序
  const sections = [
    "server",
    "clients",
    "memory",
    "stats",
    "replication",
    "keyspace",
  ];
  const sectionLabels: Record<string, string> = {
    server: t("monitor.sectionServer"),
    clients: t("monitor.sectionClients"),
    memory: t("monitor.sectionMemory"),
    stats: t("monitor.sectionStats"),
    replication: t("monitor.sectionReplication"),
    keyspace: t("monitor.sectionKeyspace"),
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 h-full overflow-y-auto content-start">
      {sections.map((section) => {
        const data = info[section];
        if (!data || Object.keys(data).length === 0) return null;
        return (
          <div
            key={section}
            className="rounded-xl border border-border/70 bg-card shadow-2xs overflow-hidden flex flex-col"
          >
            <div className="px-3.5 py-2 border-b border-border/60 bg-muted/35">
              <h4 className="text-xs font-semibold text-foreground">
                {sectionLabels[section] || section}
              </h4>
            </div>
            <div className="divide-y divide-border/40 px-3.5">
              {Object.entries(data).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 py-1.5 text-xs"
                >
                  <span className="text-muted-foreground truncate shrink-0">
                    {key}
                  </span>
                  <span
                    className="font-mono tabular-nums text-foreground truncate text-right select-text"
                    title={value}
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
