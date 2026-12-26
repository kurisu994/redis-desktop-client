"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMonitorStore, type MonitorTab } from "@/stores/monitor-store";
import { useConnectionStore } from "@/stores/connection-store";
import {
  getServerInfo,
  getSlowLog,
  resetSlowLog,
  startMonitor,
  stopMonitor,
} from "@/lib/tauri-api";
import { InfoCards, ServerInfoPanel } from "./server-info";
import { RealtimeCharts } from "./realtime-charts";
import { SlowLog } from "./slow-log";
import { LogPanel } from "./log-panel";
import { listen } from "@tauri-apps/api/event";

/** 刷新间隔选项 (ms) */
const INTERVAL_OPTIONS = [
  { label: "1s", value: "1000" },
  { label: "2s", value: "2000" },
  { label: "5s", value: "5000" },
  { label: "10s", value: "10000" },
];

/** 监控主页面 — 整合服务器信息、实时图表、慢查询 */
export function MonitorPage() {
  const { t } = useTranslation();
  const { activeConnectionId } = useConnectionStore();
  const {
    activeTab,
    setActiveTab,
    serverInfo,
    setServerInfo,
    slowLog,
    setSlowLog,
    snapshots,
    addSnapshot,
    refreshInterval,
    setRefreshInterval,
    paused,
    setPaused,
    loading,
    setLoading,
    logEntries,
    addLogEntry,
    clearLogEntries,
    monitoring,
    setMonitoring,
    resetMonitor,
  } = useMonitorStore();

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /** 加载服务器信息 */
  const fetchServerInfo = useCallback(async () => {
    if (!activeConnectionId) return;
    try {
      setLoading(true);
      const info = await getServerInfo(activeConnectionId);
      setServerInfo(info);

      // 提取监控指标用于实时图表
      const stats = info.stats || {};
      const memory = info.memory || {};
      const clients = info.clients || {};

      const hits = parseInt(stats.keyspace_hits || "0", 10);
      const misses = parseInt(stats.keyspace_misses || "0", 10);
      const hitRate = hits + misses > 0 ? (hits / (hits + misses)) * 100 : 0;

      addSnapshot({
        timestamp: Date.now(),
        ops_per_sec: parseInt(stats.instantaneous_ops_per_sec || "0", 10),
        used_memory: parseInt(memory.used_memory || "0", 10),
        connected_clients: parseInt(clients.connected_clients || "0", 10),
        hit_rate: hitRate,
      });
    } catch (err) {
      console.error("获取服务器信息失败:", err);
    } finally {
      setLoading(false);
    }
  }, [activeConnectionId, setServerInfo, addSnapshot, setLoading]);

  /** 加载慢查询 */
  const fetchSlowLog = useCallback(async () => {
    if (!activeConnectionId) return;
    try {
      const entries = await getSlowLog(activeConnectionId);
      setSlowLog(entries);
    } catch (err) {
      console.error("获取慢查询日志失败:", err);
    }
  }, [activeConnectionId, setSlowLog]);

  /** 清空慢查询 */
  const handleResetSlowLog = useCallback(async () => {
    if (!activeConnectionId) return;
    try {
      await resetSlowLog(activeConnectionId);
      setSlowLog([]);
    } catch (err) {
      console.error("清空慢查询失败:", err);
    }
  }, [activeConnectionId, setSlowLog]);

  // 连接变化时重置
  useEffect(() => {
    resetMonitor();
  }, [activeConnectionId, resetMonitor]);

  // 在 monitor 内部切换子 tab（从 "log" 切到 info/realtime/slowlog）时停止监控
  const [prevTab, setPrevTab] = useState(activeTab);
  useEffect(() => {
    if (prevTab !== activeTab) {
      if (prevTab === "log" && monitoring && activeConnectionId) {
        stopMonitor(activeConnectionId).catch(() => {});
        setMonitoring(false);
      }
      setPrevTab(activeTab);
    }
  }, [activeTab, prevTab, monitoring, activeConnectionId, setMonitoring]);

  // 初始加载
  useEffect(() => {
    fetchServerInfo();
    fetchSlowLog();
  }, [fetchServerInfo, fetchSlowLog]);

  // 定时刷新
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!paused && refreshInterval > 0) {
      timerRef.current = setInterval(fetchServerInfo, refreshInterval);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [paused, refreshInterval, fetchServerInfo]);

  // 监听 MONITOR 日志事件
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    const setupListener = async () => {
      const fn = await listen<string>("redis://monitor", (event) => {
        if (!active) return;
        addLogEntry({
          timestamp: Date.now(),
          message: event.payload,
        });
      });
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    };
    setupListener();
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [addLogEntry]);

  // 连接断开时停止监控
  useEffect(() => {
    if (!activeConnectionId && monitoring) {
      setMonitoring(false);
    }
  }, [activeConnectionId, monitoring, setMonitoring]);

  /** 启动日志监控 */
  const handleStartMonitor = useCallback(async () => {
    if (!activeConnectionId) return;
    try {
      await startMonitor(activeConnectionId);
      setMonitoring(true);
    } catch (err) {
      console.error("启动日志监控失败:", err);
    }
  }, [activeConnectionId, setMonitoring]);

  /** 停止日志监控 */
  const handleStopMonitor = useCallback(async () => {
    if (!activeConnectionId) return;
    try {
      await stopMonitor(activeConnectionId);
      setMonitoring(false);
    } catch (err) {
      console.error("停止日志监控失败:", err);
    }
  }, [activeConnectionId, setMonitoring]);

  return (
    <div className="flex flex-col h-full w-full p-4 gap-3 overflow-hidden bg-muted/20">
      {/* 指标卡片 */}
      {serverInfo && <InfoCards info={serverInfo} />}

      {/* 工具栏 */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as MonitorTab)}
        >
          <TabsList>
            <TabsTrigger value="info">{t("monitor.serverInfo")}</TabsTrigger>
            <TabsTrigger value="realtime">{t("monitor.realtime")}</TabsTrigger>
            <TabsTrigger value="slowlog">{t("monitor.slowLog")}</TabsTrigger>
            <TabsTrigger value="log">{t("monitor.log")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          <Select
            value={String(refreshInterval)}
            onValueChange={(val) => setRefreshInterval(parseInt(val, 10))}
          >
            <SelectTrigger className="w-[72px] h-7 text-xs tabular-nums">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVAL_OPTIONS.map((opt) => (
                <SelectItem
                  key={opt.value}
                  value={opt.value}
                  className="tabular-nums"
                >
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
        </div>
      </div>

      {/* 内容区域 */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === "info" && serverInfo && (
          <ServerInfoPanel info={serverInfo} />
        )}
        {activeTab === "info" && !serverInfo && (
          <div className="flex items-center justify-center h-full rounded-xl border border-border/70 bg-card/50 text-muted-foreground text-[13px]">
            {loading ? t("monitor.loading") : t("monitor.noData")}
          </div>
        )}
        {activeTab === "realtime" && <RealtimeCharts snapshots={snapshots} />}
        {activeTab === "slowlog" && (
          <SlowLog
            entries={slowLog}
            onRefresh={fetchSlowLog}
            onReset={handleResetSlowLog}
          />
        )}
        {activeTab === "log" && (
          <LogPanel
            entries={logEntries}
            monitoring={monitoring}
            onStart={handleStartMonitor}
            onStop={handleStopMonitor}
            onClear={clearLogEntries}
          />
        )}
      </div>
    </div>
  );
}
