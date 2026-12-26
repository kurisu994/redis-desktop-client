"use client";

import { useTranslation } from "react-i18next";
import { useCallback, useEffect } from "react";
import { useCliStore, type OutputEntry } from "@/stores/cli-store";
import { useConnectionStore } from "@/stores/connection-store";
import { useBrowserStore } from "@/stores/browser-store";
import { executeCommand } from "@/lib/tauri-api";
import { TerminalOutput } from "./terminal-output";
import { CommandInput } from "./command-input";
import { Terminal, Plus, X } from "lucide-react";

/** CLI 控制台主容器 — Tab 栏 + 终端区域 */
export function CliConsole() {
  const { t } = useTranslation();
  const { activeConnectionId, connections } = useConnectionStore();
  const { selectedDb } = useBrowserStore();
  const {
    tabs,
    activeTabId,
    addTab,
    removeTab,
    setActiveTab,
    addOutput,
    clearOutput,
    addHistory,
    setHistoryIndex,
  } = useCliStore();

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const connectionName =
    connections.find((c) => c.id === activeConnectionId)?.name || "Redis";

  /** 如果没有 Tab 且有活跃连接，自动创建一个 */
  useEffect(() => {
    if (activeConnectionId && tabs.length === 0) {
      addTab(activeConnectionId, selectedDb, `${connectionName} CLI`);
    }
  }, [activeConnectionId, tabs.length, addTab, selectedDb, connectionName]);

  /** 新建 Tab */
  const handleNewTab = useCallback(() => {
    if (!activeConnectionId) return;
    addTab(activeConnectionId, selectedDb, `${connectionName} CLI`);
  }, [activeConnectionId, selectedDb, connectionName, addTab]);

  /** 关闭 Tab */
  const handleCloseTab = useCallback(
    (e: React.MouseEvent, tabId: string) => {
      e.stopPropagation();
      removeTab(tabId);
    },
    [removeTab],
  );

  /** 执行命令 */
  const handleExecute = useCallback(
    async (command: string) => {
      if (!activeTab || !activeConnectionId) return;

      // 特殊命令处理
      const upperCmd = command.trim().toUpperCase();

      // CLEAR / CLS 清屏
      if (upperCmd === "CLEAR" || upperCmd === "CLS") {
        clearOutput(activeTab.id);
        addHistory(activeTab.id, command);
        return;
      }

      // 记录输入
      const cmdEntry: OutputEntry = {
        type: "command",
        content: command,
        timestamp: Date.now(),
      };
      addOutput(activeTab.id, cmdEntry);
      addHistory(activeTab.id, command);

      try {
        const result = await executeCommand(
          activeConnectionId,
          activeTab.db,
          command,
        );
        const resultEntry: OutputEntry = {
          type: "result",
          content: result.output,
          resultType: result.result_type,
          elapsedMs: result.elapsed_ms,
          timestamp: Date.now(),
        };
        addOutput(activeTab.id, resultEntry);
      } catch (err) {
        const errorEntry: OutputEntry = {
          type: "error",
          content: String(err),
          timestamp: Date.now(),
        };
        addOutput(activeTab.id, errorEntry);
      }
    },
    [activeTab, activeConnectionId, addOutput, addHistory, clearOutput],
  );

  /** 处理 Ctrl+L 清屏 */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "l") {
        e.preventDefault();
        if (activeTab) {
          clearOutput(activeTab.id);
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [activeTab, clearOutput]);

  if (!activeConnectionId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-2.5 bg-muted/15">
        <Terminal className="size-10 opacity-20" />
        <p className="text-[13px]">{t("cli.noConnection")}</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      {/* Tab 栏（macOS Terminal / Safari 紧凑子标签条） */}
      <div className="flex items-center h-8 bg-muted/40 border-b border-border/70 px-1.5 gap-1 shrink-0">
        <div
          className="flex items-center flex-1 gap-1 overflow-x-auto py-1"
          role="tablist"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`flex items-center h-6 rounded-[6px] text-xs shrink-0 transition-all ${
                  isActive
                    ? "bg-background text-foreground shadow-xs ring-1 ring-border/60"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="flex items-center gap-1.5 h-full min-w-0 pl-2.5 pr-1 rounded-l-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Terminal className="size-3 shrink-0 opacity-70" />
                  <span className="max-w-[120px] truncate font-medium">
                    {tab.title}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">
                    db{tab.db}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`${t("actions.close")} ${tab.title}`}
                  className="mr-1 size-4 inline-flex items-center justify-center rounded-[4px] text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  onClick={(e) => handleCloseTab(e, tab.id)}
                >
                  <X className="size-3" />
                </button>
              </div>
            );
          })}
        </div>
        {/* 新建 Tab 按钮 */}
        <button
          type="button"
          className="size-6 inline-flex items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-accent/80 transition-colors shrink-0"
          onClick={handleNewTab}
          title={t("cli.newTab")}
          aria-label={t("cli.newTab")}
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      {/* 终端区域 */}
      {activeTab ? (
        <div
          className="flex-1 flex flex-col min-h-0 bg-muted/15 dark:bg-black/25"
          data-cli-terminal
        >
          {/* 连接信息横幅 */}
          <div className="h-7 px-3 flex items-center text-[11px] font-mono text-muted-foreground bg-muted/20 border-b border-border/60 shrink-0 truncate">
            <span>
              {t("cli.connectedTo", { name: connectionName })} —{" "}
              <span className="tabular-nums">db{activeTab.db}</span>
            </span>
            <span className="ml-2 text-muted-foreground/65 truncate">
              ({t("cli.helpHint")})
            </span>
          </div>

          {/* 输出区 */}
          <TerminalOutput outputs={activeTab.outputs} />

          {/* 输入区 */}
          <CommandInput
            history={activeTab.history}
            historyIndex={activeTab.historyIndex}
            onExecute={handleExecute}
            onHistoryIndexChange={(idx) => setHistoryIndex(activeTab.id, idx)}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-2.5 bg-muted/15">
          <Terminal className="size-10 opacity-20" />
          <p className="text-[13px]">{t("cli.noTab")}</p>
          <button
            type="button"
            className="text-primary text-xs font-medium hover:underline"
            onClick={handleNewTab}
          >
            {t("cli.newTab")}
          </button>
        </div>
      )}
    </div>
  );
}
