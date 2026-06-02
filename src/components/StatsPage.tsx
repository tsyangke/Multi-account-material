"use client";

import { useState, useEffect, useCallback } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { toast } from "./Toast";
import Spinner from "./Spinner";

interface DataPoint {
  dt: string;
  bvv: number;
}

export default function StatsPage() {
  const current = useStore((s) => s.current);
  const tab = useStore((s) => s.tab);
  const refreshEpoch = useStore((s) => s.refreshEpoch);
  const [data, setData] = useState<DataPoint[]>([]);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    try {
      const d = await api<{ data: { list: DataPoint[] } }>(
        `/api/data/user/${current}?days=${days}&_t=${Date.now()}`,
        { cache: "no-store" },
      );
      setData(d.data?.list || []);
    } catch (e) {
      toast(String(e), false);
      setData([]);
    }
    setLoading(false);
  }, [current, days]);

  useEffect(() => {
    if (tab !== "sta") return;
    load();
  }, [tab, refreshEpoch, current, days, load]);

  const maxVal = Math.max(...data.map((d) => d.bvv), 1);
  const total = data.reduce((s, d) => s + d.bvv, 0);

  return (
    <div className="bg-c1 border border-bd rounded-[10px] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-bd">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">账号播放趋势</span>
          <button
            onClick={load}
            disabled={loading}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 flex items-center gap-1"
          >
            {loading ? <Spinner /> : null}
            刷新
          </button>
        </div>
          <div className="flex gap-1 bg-c2 p-1 rounded-lg border border-bd">
            {([
              { value: 1, label: "昨天" },
              { value: 7, label: "7天" },
              { value: 30, label: "30天" },
            ] as const).map((d) => (
              <button
                key={d.value}
                onClick={() => setDays(d.value)}
                className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all duration-150
                  ${days === d.value ? "bg-c1 shadow-sm text-t0" : "bg-transparent text-t2 hover:text-t0"}
                `}
              >
                {d.label}
              </button>
            ))}
          </div>
      </div>
      <div className="p-3.5">
        {loading ? (
          <div className="text-center py-8"><Spinner /></div>
        ) : data.length === 0 ? (
          <div className="text-center py-8 text-t2 text-xs">暂无数据</div>
        ) : (
          <>
            <div className="mb-2.5">
              <span className="text-[10px] text-t2 uppercase tracking-wider">总播放量</span>
              <div className="text-[22px] font-bold text-ac tabular-nums">{total.toLocaleString()}</div>
            </div>
            {data.map((d) => (
              <div key={d.dt} className="flex items-center gap-2 mb-1">
                <div className="text-[10px] text-t2 w-12 text-right flex-shrink-0 tabular-nums">{d.dt.slice(5)}</div>
                <div className="flex-1 h-[18px] bg-c2 rounded-[3px] overflow-hidden">
                  <div
                    className="h-full bg-ac rounded-[3px] transition-[width] duration-400 min-w-[2px]"
                    style={{ width: `${Math.max((d.bvv / maxVal) * 100, 1)}%` }}
                  />
                </div>
                <div className="text-[10px] text-t2 w-10 tabular-nums">{d.bvv.toLocaleString()}</div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
