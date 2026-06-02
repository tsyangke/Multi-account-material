"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { pollUntil } from "@/lib/list-refresh";
import { getVideoStatus, hasCoverReleasing } from "@/lib/video-status";
import { toast } from "./Toast";
import Spinner from "./Spinner";
import Modal from "./Modal";
import { useConfirm } from "./ConfirmModal";

interface VideoItem {
  displayName: string;
  createTime: string;
  coverImage: string;
  qipuId: number;
  status: string;
  mpFailShowText: string | null;
}

interface DataPoint {
  dt: string;
  bvv: number;
}

const PAGE_SIZE = 20;

const STATUS_FILTER_MAP: Record<string, string[]> = {
  "1": ["PUBLISHED"],
  "2": ["AUDITING", "COVER_RELEASING"],
  "3": ["PUBLISH_FAIL"],
};

export default function VideosPage() {
  const current = useStore((s) => s.current);
  const tab = useStore((s) => s.tab);
  const refreshEpoch = useStore((s) => s.refreshEpoch);
  const confirm = useConfirm();

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchDelOpen, setBatchDelOpen] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0 });

  const [statsVideo, setStatsVideo] = useState<VideoItem | null>(null);
  const [statsData, setStatsData] = useState<DataPoint[]>([]);
  const [statsDays, setStatsDays] = useState(7);
  const [statsLoading, setStatsLoading] = useState(false);

  const loadSeq = useRef(0);

  const fetchPage = useCallback(
    async (p: number, bustCache: boolean) => {
      if (!current) return [] as VideoItem[];
      const t = bustCache ? `&_t=${Date.now()}` : "";
      const d = await api<{ data: { result: VideoItem[] } }>(
        `/api/videos/${current}?page=${p}&size=${PAGE_SIZE}${t}`,
        { cache: "no-store" },
      );
      return d.data?.result || [];
    },
    [current],
  );

  const load = useCallback(
    async (p = 1, opts?: { clearSelection?: boolean }) => {
      if (!current) return;
      const seq = ++loadSeq.current;
      setLoading(true);
      if (opts?.clearSelection !== false) setSelected(new Set());
      try {
        const items = await fetchPage(p, true);
        if (seq !== loadSeq.current) return;
        setVideos(items);
        setPage(p);
        setHasMore(items.length >= PAGE_SIZE);
      } catch (e) {
        if (seq !== loadSeq.current) return;
        toast(String(e), false);
        setVideos([]);
        setHasMore(false);
      }
      if (seq === loadSeq.current) setLoading(false);
    },
    [current, fetchPage],
  );

  /** 写操作后：先乐观移除，再轮询直到远端列表不再包含已删 ID */
  const reloadAfterMutation = useCallback(
    async (removedIds: number[], p = page) => {
      if (!current) return;
      if (removedIds.length) {
        setVideos((prev) => prev.filter((v) => !removedIds.includes(v.qipuId)));
      }
      setSelected(new Set());

      const { value: items, settled } = await pollUntil(
        () => fetchPage(p, true),
        (list) => !removedIds.some((id) => list.some((v) => v.qipuId === id)),
        { maxAttempts: 5, delaysMs: [0, 500, 1000, 1500, 2500] },
      );

      setVideos(items);
      setPage(p);
      setHasMore(items.length >= PAGE_SIZE);
      if (!settled && removedIds.length) {
        toast("平台列表同步中，若仍看到已删视频请稍后再点刷新", false);
      }
    },
    [current, fetchPage, page],
  );

  useEffect(() => {
    if (tab !== "vid") return;
    setSelectionMode(false);
    load(1);
  }, [tab, refreshEpoch, current, load]);

  const filteredVideos = filter
    ? videos.filter((v) => STATUS_FILTER_MAP[filter]?.includes(v.status))
    : videos;

  const loadVideoStats = useCallback(async (v: VideoItem, days: number) => {
    if (!current) return;
    setStatsLoading(true);
    try {
      const d = await api<{ data: { list: DataPoint[] } }>(
        `/api/data/video/${current}/${v.qipuId}?days=${days}`,
        { cache: "no-store" },
      );
      setStatsData(d.data?.list || []);
    } catch (e) {
      toast(String(e), false);
      setStatsData([]);
    }
    setStatsLoading(false);
  }, [current]);

  function openStats(v: VideoItem) {
    setStatsVideo(v);
    setStatsDays(7);
    setStatsData([]);
    loadVideoStats(v, 7);
  }

  function changeStatsDays(days: number) {
    setStatsDays(days);
    if (statsVideo) loadVideoStats(statsVideo, days);
  }

  function toggleSelect(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelected(new Set());
  }

  async function delVid(id: number, name: string) {
    if (!current) return;
    const ok = await confirm({
      title: "删除平台视频",
      message: `确定从爱奇艺平台删除视频「${name || id}」？\n此操作不可恢复，视频将从平台永久移除。`,
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    setDeletingId(id);
    try {
      await api(`/api/videos/${current}/${id}`, { method: "DELETE" });
      toast("已删除");
      await reloadAfterMutation([id], page);
    } catch (e) {
      toast(String(e), false);
    }
    setDeletingId(null);
  }

  async function doBatchDelete() {
    if (!current) return;
    const ids = Array.from(selected);
    const total = ids.length;
    setBatchDeleting(true);
    setBatchProgress({ done: 0, total, ok: 0, fail: 0 });

    const succeeded: number[] = [];
    let ok = 0;
    let fail = 0;
    for (const id of ids) {
      try {
        await api(`/api/videos/${current}/${id}`, { method: "DELETE" });
        ok++;
        succeeded.push(id);
      } catch {
        fail++;
      }
      setBatchProgress({ done: ok + fail, total, ok, fail });
    }

    toast(`${ok} 个视频已删除${fail ? `，${fail} 个失败` : ""}`);
    setBatchDelOpen(false);
    setBatchDeleting(false);
    setBatchProgress({ done: 0, total: 0, ok: 0, fail: 0 });
    exitSelectionMode();
    await reloadAfterMutation(succeeded, page);
  }

  const statsMax = Math.max(...statsData.map((d) => d.bvv), 1);
  const statsTotal = statsData.reduce((s, d) => s + d.bvv, 0);
  const showCoverHint = hasCoverReleasing(videos);

  return (
    <div className="bg-c1 border border-bd rounded-[10px] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-bd">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">爱奇艺平台视频</span>
          {!loading && videos.length > 0 && (
            <span className="text-[10px] text-t2 tabular-nums">
              第 {page} 页 / {filteredVideos.length} 条{filter && filteredVideos.length !== videos.length ? ` (共 ${videos.length})` : ""}
            </span>
          )}
        </div>
        <div className="flex gap-1.5 flex-wrap justify-end">
          <button
            onClick={() => {
              if (selectionMode) exitSelectionMode();
              else setSelectionMode(true);
            }}
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium border shadow-sm cursor-pointer transition-all duration-150
              ${selectionMode
                ? "border-ac2 bg-ac1 text-ac"
                : "border-bd bg-c1 text-t0 hover:bg-ch hover:border-bdh"
              }`}
          >
            {selectionMode ? "退出批量" : "批量操作"}
          </button>
          <select
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setSelected(new Set()); }}
            className="px-2.5 py-1.5 rounded-md border border-bd bg-c1 text-t0 text-[12px] font-[inherit] cursor-pointer shadow-sm outline-none focus:border-ac2 transition-colors duration-150"
          >
            <option value="">全部</option>
            <option value="1">已发布</option>
            <option value="2">审核中</option>
            <option value="3">失败</option>
          </select>
          <button
            onClick={() => load(page, { clearSelection: false })}
            disabled={loading}
            className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5"
          >
            {loading ? <Spinner /> : null}
            刷新
          </button>
        </div>
      </div>

      {selectionMode && selected.size === 0 && (
        <div className="px-3.5 py-2 border-b border-bd bg-c2/60 text-[11px] text-t1">
          点击视频左上角勾选框，可多选后批量删除
        </div>
      )}

      {showCoverHint && (
        <div className="px-3.5 py-2.5 border-b border-bd bg-wn1/40 text-[11px] text-wn leading-relaxed">
          部分视频处于「封面处理中」：平台正在处理自定义封面，完成后将自动进入审核，通常需数分钟，请稍后刷新。
        </div>
      )}

      {selectionMode && selected.size > 0 && (
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-bd bg-ac1/50">
          <div className="flex items-center gap-3">
            <span className="text-[12px] font-medium text-ac">
              已选择 {selected.size} 个视频
            </span>
            <button
              onClick={
                selected.size === filteredVideos.length
                  ? () => setSelected(new Set())
                  : () => setSelected(new Set(filteredVideos.map((v) => v.qipuId)))
              }
              className="text-[11px] text-t1 hover:text-t0 cursor-pointer bg-transparent border-0 underline decoration-dotted underline-offset-2"
            >
              {selected.size === filteredVideos.length ? "取消全选" : "全选当前页"}
            </button>
          </div>
          <button
            onClick={() => setBatchDelOpen(true)}
            className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-dg/30 bg-dg1 text-dg shadow-sm cursor-pointer hover:bg-dg hover:text-white transition-all duration-150"
          >
            批量删除
          </button>
        </div>
      )}

      {loading && videos.length === 0 ? (
        <div className="text-center py-8"><Spinner /></div>
      ) : filteredVideos.length === 0 ? (
        <div className="text-center py-8 text-t2 text-xs">
          {filter && videos.length > 0 ? "当前筛选条件下无匹配视频" : "暂无视频"}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2.5 p-3.5">
            {filteredVideos.map((v) => {
              const st = getVideoStatus(v.status);
              const isDeleting = deletingId === v.qipuId;
              const isSelected = selected.has(v.qipuId);
              const showCheckbox = selectionMode;
              return (
                <div
                  key={v.qipuId}
                  className={`relative bg-c2 border rounded-[10px] overflow-hidden transition-all duration-150 group
                    ${isSelected ? "border-ac ring-1 ring-ac/30" : "border-bd hover:border-bdh"}
                  `}
                >
                  {showCheckbox && (
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSelect(v.qipuId); }}
                      className={`absolute top-2 left-2 z-10 w-5 h-5 rounded border-[1.5px] flex items-center justify-center transition-all duration-150 cursor-pointer backdrop-blur-sm
                        ${isSelected ? "border-ac bg-ac" : "border-bd bg-c1/90"}
                      `}
                      aria-label={isSelected ? "取消选择" : "选择视频"}
                    >
                      {isSelected && (
                        <svg className="w-3 h-3 text-white" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3.5 8.5L6.5 11.5L12.5 4.5" />
                        </svg>
                      )}
                    </button>
                  )}

                  {v.coverImage && (
                    <img
                      src={v.coverImage}
                      alt=""
                      className="w-full h-[130px] object-cover bg-c0"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  )}
                  <div className="p-2.5">
                    <h4 className="text-xs font-medium leading-snug mb-1.5 line-clamp-2">{v.displayName || "无标题"}</h4>
                    <div className="flex justify-between items-center gap-1">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${st.cls}`} title={st.hint}>
                        {st.label}
                      </span>
                      <span className="text-[10px] text-t2 flex-shrink-0">{v.createTime || ""}</span>
                    </div>
                    {st.hint && v.status === "COVER_RELEASING" && (
                      <p className="text-[10px] text-wn mt-1 leading-snug">{st.hint}</p>
                    )}
                    {v.mpFailShowText && <p className="text-[10px] text-dg mt-1">{v.mpFailShowText}</p>}
                    <div className="mt-2.5 flex gap-1.5">
                      {v.status === "PUBLISHED" && (
                        <button
                          onClick={() => openStats(v)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150"
                        >
                          数据
                        </button>
                      )}
                      <button
                        onClick={() => delVid(v.qipuId, v.displayName)}
                        disabled={isDeleting}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-dg cursor-pointer hover:bg-dg1 hover:border-dg/50 transition-all duration-150 disabled:opacity-30 flex items-center gap-1"
                      >
                        {isDeleting ? <><Spinner /> 删除中</> : "删除"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 border-t border-bd">
            <button
              onClick={() => load(page - 1)}
              disabled={page <= 1 || loading}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              上一页
            </button>
            <span className="text-[11px] text-t2 tabular-nums">第 {page} 页</span>
            <button
              onClick={() => load(page + 1)}
              disabled={!hasMore || loading}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              下一页
            </button>
          </div>
        </>
      )}

      <Modal
        open={!!statsVideo}
        onClose={() => setStatsVideo(null)}
        title={`播放数据 - ${statsVideo?.displayName || ""}`}
        footer={
          <button onClick={() => setStatsVideo(null)} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">关闭</button>
        }
      >
        <div className="flex justify-between items-center mb-3">
          <div>
            <span className="text-[10px] text-t2">总播放量</span>
            <div className="text-lg font-bold text-ac tabular-nums">{statsTotal.toLocaleString()}</div>
          </div>
          <div className="flex gap-1 bg-c2 p-1 rounded-lg border border-bd">
            {([
              { value: 1, label: "昨天" },
              { value: 7, label: "7天" },
              { value: 30, label: "30天" },
            ] as const).map((d) => (
              <button
                key={d.value}
                onClick={() => changeStatsDays(d.value)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all duration-150
                  ${statsDays === d.value ? "bg-c1 shadow-sm text-t0" : "bg-transparent text-t2 hover:text-t0"}
                `}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
        {statsLoading ? (
          <div className="text-center py-6"><Spinner /></div>
        ) : statsData.length === 0 ? (
          <div className="text-center py-6 text-t2 text-xs">暂无数据</div>
        ) : (
          <div className="space-y-1">
            {statsData.map((d) => (
              <div key={d.dt} className="flex items-center gap-2">
                <div className="text-[10px] text-t2 w-12 text-right flex-shrink-0 tabular-nums">{d.dt.slice(5)}</div>
                <div className="flex-1 h-[18px] bg-c2 rounded-[3px] overflow-hidden">
                  <div
                    className="h-full bg-ac rounded-[3px] transition-[width] duration-400 min-w-[2px]"
                    style={{ width: `${Math.max((d.bvv / statsMax) * 100, 1)}%` }}
                  />
                </div>
                <div className="text-[10px] text-t2 w-10 tabular-nums">{d.bvv.toLocaleString()}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={batchDelOpen}
        onClose={() => { if (!batchDeleting) setBatchDelOpen(false); }}
        title="批量删除视频"
        footer={
          batchDeleting ? undefined : (
            <>
              <button onClick={() => setBatchDelOpen(false)} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
              <button onClick={doBatchDelete} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent bg-dg text-white shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150">
                确认删除
              </button>
            </>
          )
        }
      >
        {batchDeleting ? (
          <div className="py-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-t1">
                正在删除... {batchProgress.done}/{batchProgress.total}
              </span>
              <span className="text-[11px] tabular-nums">
                <span className="text-ac">{batchProgress.ok} 成功</span>
                {batchProgress.fail > 0 && <span className="text-dg ml-2">{batchProgress.fail} 失败</span>}
              </span>
            </div>
            <div className="w-full h-2 bg-c2 rounded-full overflow-hidden">
              <div
                className="h-full bg-dg rounded-full transition-[width] duration-300"
                style={{ width: batchProgress.total ? `${(batchProgress.done / batchProgress.total) * 100}%` : "0%" }}
              />
            </div>
            <p className="text-[10px] text-t2 mt-2">
              删除过程中请勿关闭窗口，此操作不可恢复
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs text-t1 mb-2">
              确定从爱奇艺平台删除以下 <strong className="text-dg">{selected.size}</strong> 个视频？此操作不可恢复。
            </p>
            <div className="max-h-48 overflow-y-auto text-[11px] text-t2 leading-7">
              {videos
                .filter((v) => selected.has(v.qipuId))
                .map((v) => (
                  <div key={v.qipuId} className="flex justify-between items-center">
                    <span className="truncate mr-2">{v.displayName || "无标题"}</span>
                    <span className="text-t2 flex-shrink-0">{v.createTime}</span>
                  </div>
                ))}
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
