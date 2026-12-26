"use client";

import { useEffect, useRef } from "react";
import type { OutputEntry } from "@/stores/cli-store";

/** 结果类型颜色映射 */
function getResultColor(resultType?: string): string {
  switch (resultType) {
    case "ok":
      return "text-[#248A3D] dark:text-[#30D158]";
    case "error":
      return "text-destructive";
    case "integer":
      return "text-primary";
    case "nil":
      return "text-muted-foreground italic";
    case "bulk":
      return "text-[#9A5B00] dark:text-[#FFB340]";
    case "array":
      return "text-[#6E36B8] dark:text-[#BF5AF2]";
    default:
      return "text-foreground";
  }
}

interface TerminalOutputProps {
  outputs: OutputEntry[];
}

/** 终端输出区域 — 展示命令和执行结果 */
export function TerminalOutput({ outputs }: TerminalOutputProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [outputs]);

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-y-auto font-mono text-[13px] leading-[1.55] px-3 py-2.5 space-y-1 select-text"
    >
      {outputs.map((entry, i) => (
        <div key={i}>
          {entry.type === "command" ? (
            <div className="flex items-start gap-1.5">
              <span className="text-primary font-medium shrink-0 select-none">
                &gt;
              </span>
              <span className="text-foreground font-medium">
                {entry.content}
              </span>
            </div>
          ) : entry.type === "error" ? (
            <div className="text-destructive whitespace-pre-wrap pl-3.5">
              {entry.content}
            </div>
          ) : (
            <div className="pl-3.5">
              <span
                className={`whitespace-pre-wrap ${getResultColor(entry.resultType)}`}
              >
                {entry.content}
              </span>
              {entry.elapsedMs !== undefined && (
                <span className="text-muted-foreground/75 text-[11px] tabular-nums ml-2 select-none">
                  ({entry.elapsedMs}ms)
                </span>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
