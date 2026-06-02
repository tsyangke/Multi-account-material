"use client";

import { useState, useEffect, useCallback } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { toast } from "./Toast";
import Spinner from "./Spinner";

interface PublishRecord {
  published_at: string;
  result: { qipuId?: number; synced_from_remote?: boolean } | null;
}

export default function HistoryPage() {
  const current = useStore((s) => s.current);
  const tab = useStore((s) => s.tab);
  const refreshEpoch = useStore((s) => s.refreshEpoch);
  const accounts = useStore((s) => s.accounts);
  const [records, setRecords] = useState<Array<[string, PublishRecord]>>([]);
  const [loading, setLoading] = useState(false);

  const acct = accounts.find((a) => a.code === current);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    try {
      const d = await api<{ records: Record<string, PublishRecord> }>(
        `/api/history/${current}?_t=${Date.now()}`,
        { cache: "no-store" },
      );
      const entries = Object.entries(d.records);
      entries.sort((a, b) => (b[1].published_at || "").localeCompare(a[1].published_at || ""));
      setRecords(entries);
    } catch (e) {
      toast(String(e), false);
    }
    setLoading(false);
  }, [current]);

  useEffect(() => {
    if (tab !== "his") return;
    load();
  }, [tab, refreshEpoch, current, load]);

  return (
    <div className="bg-c1 border border-bd rounded-[10px] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-bd">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">发布记录</span>
          {!loading && records.length > 0 && (
            <span className="text-[10px] text-t2 tabular-nums">{records.length} 条</span>
          )}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5"
        >
          {loading ? <Spinner /> : null}
          刷新
        </button>
      </div>
      {loading && records.length === 0 ? (
        <div className="text-center py-8"><Spinner /></div>
      ) : records.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-t2">
          <svg className="w-8 h-8 mb-2 opacity-30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="text-xs mb-1">暂无发布记录</p>
          <p className="text-[10px] opacity-50">
            {acct ? "发布素材后，记录将显示在这里" : "请先选择一个账号"}
          </p>
        </div>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">文件</th>
              <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">发布时间</th>
              <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">来源</th>
              <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">qipuId</th>
            </tr>
          </thead>
          <tbody>
            {records.map(([name, r]) => (
              <tr key={name} className="hover:bg-c2 transition-colors duration-150">
                <td className="px-3.5 py-2 text-xs border-t border-bd max-w-60 overflow-hidden text-ellipsis whitespace-nowrap" title={name}>{name}</td>
                <td className="px-3.5 py-2 text-xs border-t border-bd text-t2">
                  {r.published_at ? r.published_at.replace("T", " ").slice(0, 19) : "-"}
                </td>
                <td className="px-3.5 py-2 text-xs border-t border-bd">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${
                    r.result?.synced_from_remote ? "bg-c2 text-t2" : "bg-ac1 text-ac"
                  }`}>
                    {r.result?.synced_from_remote ? "远端同步" : "本地发布"}
                  </span>
                </td>
                <td className="px-3.5 py-2 text-xs border-t border-bd text-t2 font-mono text-[11px]">
                  {r.result?.qipuId ?? "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
