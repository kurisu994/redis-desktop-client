"use client";

import { useEffect, useRef } from "react";

import { TitleBar } from "@/components/layout/title-bar";
import { Sidebar } from "@/components/layout/sidebar";
import { TabBar } from "@/components/layout/tab-bar";
import { ConnectionBanner } from "@/components/layout/connection-banner";
import { WelcomePage } from "@/components/layout/welcome-page";
import { ConnectionDialog } from "@/components/connection/connection-dialog";
import { CommandPalette } from "@/components/command-palette";
import { DataBrowser } from "@/components/browser/data-browser";
import { CliConsole } from "@/components/cli/cli-console";
import { MonitorPage } from "@/components/monitor/monitor-page";
import { PubSubPage } from "@/components/pubsub/pubsub-page";
import { SettingsPage } from "@/components/layout/settings-page";
import { ErrorBoundary } from "@/components/error-boundary";
import { UpdateDialog } from "@/components/update-dialog";
import { SshTofuDialog } from "@/components/ssh-tofu-dialog";
import { isSessionOpen, useConnectionStore } from "@/stores/connection-store";
import { useMonitorStore } from "@/stores/monitor-store";
import { stopMonitor } from "@/lib/tauri-api";
import { useAppStore } from "@/stores/app-store";
import { useGlobalShortcuts } from "@/hooks/use-global-shortcuts";
import { useUpdateChecker } from "@/hooks/use-update-checker";
import { useSshTofuListener } from "@/hooks/use-ssh-tofu-listener";
import { useConnectionHeartbeat } from "@/hooks/use-connection-heartbeat";

/** 应用主页 — 三栏布局 */
export default function Home() {
  const activeConnectionId = useConnectionStore((s) => s.activeConnectionId);
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);

  // 注册全局快捷键
  useGlobalShortcuts();

  // 启动时自动检查更新
  const { updateAvailable, dismissUpdate } = useUpdateChecker();

  // 监听 SSH TOFU 确认请求
  const { currentRequest, accept, reject, dismiss } = useSshTofuListener();

  // 监听连接心跳状态事件与窗口唤醒探活
  useConnectionHeartbeat();

  // 监控日志生命周期：关闭 monitor tab 或断开连接时停止后台 MONITOR
  const prevConnRef = useRef(activeConnectionId);
  useEffect(() => {
    const monitorTabExists = tabs.some((t) => t.type === "monitor");
    const { monitoring, setMonitoring, resetMonitor } =
      useMonitorStore.getState();

    // 连接切换时停止旧连接的 MONITOR
    if (
      prevConnRef.current &&
      prevConnRef.current !== activeConnectionId &&
      monitoring
    ) {
      stopMonitor(prevConnRef.current).catch(() => {});
      setMonitoring(false);
      resetMonitor();
    }
    prevConnRef.current = activeConnectionId;

    // monitor tab 被关闭 或 连接断开时停止 MONITOR
    if (monitoring && (!monitorTabExists || !activeConnectionId)) {
      const connId = activeConnectionId || prevConnRef.current;
      if (connId) {
        stopMonitor(connId).catch(() => {});
      }
      setMonitoring(false);
    }
  }, [tabs, activeConnectionId]);

  // 判断当前是否有已打开的连接会话（含重连中与断线待重连，避免卸载工作区）
  const hasOpenSession =
    activeConnectionId !== null &&
    isSessionOpen(connectionStatus[activeConnectionId]);

  // 获取当前活跃 Tab 的类型
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const activeType = activeTab?.type ?? "browser";

  /** 根据活跃 Tab 类型和连接状态渲染主内容区 */
  const renderMainContent = () => {
    // 设置页面无需连接
    if (activeType === "settings") return <SettingsPage />;
    if (!hasOpenSession) return <WelcomePage />;
    switch (activeType) {
      case "cli":
        return <CliConsole />;
      case "monitor":
        return <MonitorPage />;
      case "pubsub":
        return <PubSubPage />;
      default:
        return <DataBrowser />;
    }
  };

  return (
    <div className="flex flex-col h-screen bg-background text-foreground">
      <TitleBar />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <div className="flex-1 flex flex-col overflow-hidden">
          <TabBar />
          {activeType !== "settings" && hasOpenSession && <ConnectionBanner />}
          <main className="flex-1 flex overflow-hidden">
            <ErrorBoundary>{renderMainContent()}</ErrorBoundary>
          </main>
        </div>
      </div>
      <ConnectionDialog />
      <CommandPalette />
      <UpdateDialog updateInfo={updateAvailable} onDismiss={dismissUpdate} />
      <SshTofuDialog
        request={currentRequest}
        onAccept={accept}
        onReject={reject}
        onDismiss={dismiss}
      />
    </div>
  );
}
