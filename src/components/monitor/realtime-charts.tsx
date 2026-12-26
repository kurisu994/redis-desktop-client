"use client";

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { MonitorSnapshot } from "@/stores/monitor-store";

/** 统一的 Recharts Tooltip 样式（对齐 macOS 浮层质感） */
const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--popover-foreground)",
  boxShadow: "0 6px 20px -4px rgba(0, 0, 0, 0.16)",
  padding: "6px 10px",
};

const AXIS_TICK_STYLE = {
  fontSize: 10,
  fill: "var(--muted-foreground)",
};

/** 实时监控图表 — 展示 ops/sec、内存、连接数、命中率 */
export function RealtimeCharts({
  snapshots,
}: {
  snapshots: MonitorSnapshot[];
}) {
  const { t } = useTranslation();

  /** 格式化图表数据 */
  const chartData = useMemo(
    () =>
      snapshots.map((s) => ({
        time: new Date(s.timestamp).toLocaleTimeString(),
        ops: s.ops_per_sec,
        memory: Math.round((s.used_memory / 1024 / 1024) * 100) / 100,
        clients: s.connected_clients,
        hitRate: Math.round(s.hit_rate * 100) / 100,
      })),
    [snapshots],
  );

  if (chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-full rounded-xl border border-border/70 bg-card/50 text-muted-foreground text-[13px]">
        {t("monitor.waitingData")}
      </div>
    );
  }

  const latest = chartData[chartData.length - 1];

  return (
    <div className="grid grid-cols-2 gap-3 h-full content-stretch">
      {/* ops/sec 图表 */}
      <ChartCard
        title={t("monitor.opsPerSec")}
        value={latest.ops.toLocaleString()}
        dotClass="bg-[#007AFF] dark:bg-[#0A84FF]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip contentStyle={TOOLTIP_CONTENT_STYLE} />
            <Line
              type="monotone"
              dataKey="ops"
              stroke="#007AFF"
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 内存 (MB) 图表 */}
      <ChartCard
        title={t("monitor.memoryMB")}
        value={`${latest.memory} MB`}
        dotClass="bg-[#FF9500] dark:bg-[#FF9F0A]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip contentStyle={TOOLTIP_CONTENT_STYLE} />
            <Line
              type="monotone"
              dataKey="memory"
              stroke="#FF9500"
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 连接数图表 */}
      <ChartCard
        title={t("monitor.connectedClients")}
        value={latest.clients.toLocaleString()}
        dotClass="bg-[#AF52DE] dark:bg-[#BF5AF2]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip contentStyle={TOOLTIP_CONTENT_STYLE} />
            <Line
              type="monotone"
              dataKey="clients"
              stroke="#AF52DE"
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 命中率 (%) 图表 */}
      <ChartCard
        title={t("monitor.hitRate")}
        value={`${latest.hitRate}%`}
        dotClass="bg-[#34C759] dark:bg-[#30D158]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={40}
              domain={[0, 100]}
            />
            <Tooltip contentStyle={TOOLTIP_CONTENT_STYLE} />
            <Line
              type="monotone"
              dataKey="hitRate"
              stroke="#34C759"
              strokeWidth={1.75}
              dot={false}
              name="%"
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

/** 单个监控图表卡片容器 */
function ChartCard({
  title,
  value,
  dotClass,
  children,
}: {
  title: string;
  value: string;
  dotClass: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card shadow-2xs p-3.5 flex flex-col min-h-0">
      <div className="flex items-center justify-between gap-2 mb-2.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`size-2 rounded-full shrink-0 ${dotClass}`} />
          <h4 className="text-xs font-semibold text-foreground truncate">
            {title}
          </h4>
        </div>
        <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground shrink-0">
          {value}
        </span>
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}
