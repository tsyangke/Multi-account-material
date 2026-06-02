"use client";

import { useState, useEffect, useRef } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { toast } from "./Toast";
import ThemeToggle from "./ThemeToggle";

export default function Header({ onAddAccount }: { onAddAccount: () => void }) {
  const watching = useStore((s) => s.watching);
  const watchingAccounts = useStore((s) => s.watchingAccounts);
  const fetchWatcher = useStore((s) => s.fetchWatcher);

  const [platform, setPlatform] = useState("");
  const [tipVisible, setTipVisible] = useState(false);
  const tipTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setPlatform(window.electronAPI?.platform ?? "");
  }, []);

  const isMac = platform === "darwin";
  const isWin = platform === "win32";

  async function toggleWatcher() {
    try {
      await api(`/api/watcher/${watching ? "stop" : "start"}`, { method: "POST" });
      await fetchWatcher();
      toast(watching ? "监听已关闭" : "监听已开启");
    } catch (e) {
      toast(String(e), false);
    }
  }

  function showTip() {
    clearTimeout(tipTimeout.current);
    setTipVisible(true);
  }

  function hideTip() {
    tipTimeout.current = setTimeout(() => setTipVisible(false), 150);
  }

  return (
    <header
      data-drag-region
      className={`flex items-center justify-between h-14 bg-c1 border-b border-bd sticky top-0 z-100 ${
        isMac ? "pl-[80px] pr-6" : isWin ? "pl-4 pr-[140px]" : "px-6"
      }`}
    >
      <div className="flex items-center gap-2.5 text-[14px] font-semibold tracking-tight select-none">
        <div className="w-6 h-6 rounded-[6px] bg-ac grid place-items-center text-[10px] font-bold text-white shadow-sm">
          iQ
        </div>
        iQ Publisher
      </div>
      <div className="flex items-center gap-1.5" data-no-drag>
        <ThemeToggle />
        <div className="relative flex items-center gap-1">
          <button
            onClick={toggleWatcher}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border cursor-pointer transition-all duration-150 bg-c1 shadow-sm
              ${watching ? "border-ac2 text-ac bg-ac1 shadow-none" : "border-bd text-t2 hover:border-bdh hover:text-t0"}
            `}
          >
            <span
              className="w-[6px] h-[6px] rounded-full bg-current"
              style={watching ? { animation: "blink 2s infinite" } : { opacity: 0.5 }}
            />
            监听{watching ? ` (${watchingAccounts.length})` : ""}
          </button>
          <span
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-t2 border border-bd cursor-help select-none hover:text-t0 hover:border-bdh transition-colors"
          >
            ?
          </span>
          {tipVisible && (
            <div
              onMouseEnter={showTip}
              onMouseLeave={hideTip}
              className="absolute top-full right-0 mt-2 w-64 p-3 rounded-lg border border-bd bg-c1 shadow-lg text-[11px] text-t1 leading-relaxed z-50"
            >
              <p className="font-medium text-t0 mb-1.5">文件夹监听 - 自动发布</p>
              <p className="mb-1.5">
                开启后，当有新视频文件通过系统文件管理器（Finder / 资源管理器）放入账号绑定的素材目录时，将自动检测并发布到平台。
              </p>
              <p className="text-t2">
                通过本软件内上传或拖拽添加的文件不会触发自动发布，需手动点击发布按钮。
              </p>
            </div>
          )}
        </div>
        <button
          onClick={onAddAccount}
          className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150"
        >
          添加账号
        </button>
      </div>
    </header>
  );
}
