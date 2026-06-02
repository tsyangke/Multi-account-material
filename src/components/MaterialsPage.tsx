"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { toast } from "./Toast";
import Modal from "./Modal";
import Spinner from "./Spinner";
import { useConfirm } from "./ConfirmModal";

function fmtSize(b: number) {
  if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
  if (b < 1073741824) return (b / 1048576).toFixed(1) + " MB";
  return (b / 1073741824).toFixed(2) + " GB";
}

function fmtSpeed(bps: number) {
  if (bps < 1048576) return (bps / 1024).toFixed(0) + " KB/s";
  return (bps / 1048576).toFixed(1) + " MB/s";
}

function fmtEta(sec: number) {
  if (sec < 60) return `${Math.ceil(sec)}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${Math.ceil(sec % 60)}s`;
  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
}

const STAGE_LABELS: Record<string, string> = {
  prepare: "准备中",
  uploading: "上传中",
  finishing: "处理中",
  cover: "上传封面",
  publishing: "发布中",
  done: "完成",
  error: "失败",
};

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  pending: { label: "待发布", className: "bg-wn1 text-wn" },
  published: { label: "已发布", className: "bg-ac1 text-ac" },
  reviewing: { label: "审核中", className: "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400" },
  publishing: { label: "发布中", className: "bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400" },
  failed: { label: "审核失败", className: "bg-dg1 text-dg" },
};

const UPLOAD_STATEMENTS = [
  { value: 0, label: "原创" },
  { value: 1, label: "转载" },
  { value: 2, label: "合作" },
  { value: 3, label: "自制" },
];

/** 与 config 默认 file_size_threshold_mb 保持一致 */
const SMALL_FILE_MAX_MB = 100;

interface PublishProgress {
  stage: string;
  stageLabel: string;
  percent: number;
  speed: number;
  eta: number;
  chunksDone: number;
  chunksTotal: number;
  bytesUploaded: number;
  bytesTotal: number;
  error?: string;
}

type FileTab = "dir" | "upload";

export default function MaterialsPage() {
  const current = useStore((s) => s.current);
  const tab = useStore((s) => s.tab);
  const refreshEpoch = useStore((s) => s.refreshEpoch);
  const materials = useStore((s) => s.materials);
  const accounts = useStore((s) => s.accounts);
  const fetchMaterials = useStore((s) => s.fetchMaterials);
  const loading = useStore((s) => s.loading);

  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileTab, setFileTab] = useState<FileTab>("dir");

  const [pubTarget, setPubTarget] = useState<string | null>(null);
  const [pubTitle, setPubTitle] = useState("");
  const [pubDesc, setPubDesc] = useState("");
  const [pubTags, setPubTags] = useState("");
  const [pubStatement, setPubStatement] = useState(0);
  const [pubCover, setPubCover] = useState<File | null>(null);
  const [pubCoverPreview, setPubCoverPreview] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [pubProgress, setPubProgress] = useState<PublishProgress | null>(null);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batching, setBatching] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0 });
  const [batchCurrentFile, setBatchCurrentFile] = useState("");

  const [multiOpen, setMultiOpen] = useState(false);
  const [multiFile, setMultiFile] = useState("");
  const [multiAccounts, setMultiAccounts] = useState<Set<string>>(new Set());
  const [multiPublishing, setMultiPublishing] = useState(false);
  const [multiProgress, setMultiProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0 });
  const [multiTitle, setMultiTitle] = useState("");
  const [multiDesc, setMultiDesc] = useState("");
  const [multiTags, setMultiTags] = useState("");
  const [multiStatement, setMultiStatement] = useState(0);
  const [multiResults, setMultiResults] = useState<Array<{account: string; accountName: string; success: boolean; error?: string}> | null>(null);

  const [resetting, setResetting] = useState(false);
  const [deletingMat, setDeletingMat] = useState<string | null>(null);
  const autoSyncRef = useRef(false);

  const confirm = useConfirm();

  useEffect(() => {
    if (tab !== "mat") return;
    fetchMaterials();
  }, [tab, refreshEpoch, current, fetchMaterials]);

  useEffect(() => {
    if (tab !== "mat" || !current || autoSyncRef.current) return;
    const hasTransitional = materials.some(
      (m) => m.status === "publishing" || m.status === "reviewing",
    );
    if (!hasTransitional) return;
    autoSyncRef.current = true;
    (async () => {
      try {
        await api(`/api/materials/${current}/reset`, { method: "POST" });
        await fetchMaterials();
      } catch { /* silent */ }
    })();
  }, [tab, current, materials, fetchMaterials]);

  useEffect(() => {
    autoSyncRef.current = false;
  }, [current, refreshEpoch]);

  const acct = accounts.find((a) => a.code === current);
  const pending = materials.filter((m) => m.status === "pending" || m.status === "failed");
  const dirOk = acct?.dir_status?.exists && acct?.dir_status?.readable;

  const upload = useCallback(async (files: FileList) => {
    if (!current || !files.length) return;
    setUploading(true);
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("files", f);
    try {
      const d = await api<{ count: number; skipped: string[] }>(
        `/api/materials/${current}/upload`,
        { method: "POST", body: fd },
      );
      let msg = `已上传 ${d.count} 个文件`;
      if (d.skipped?.length) msg += `，${d.skipped.length} 个格式不支持`;
      toast(msg);
      await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setUploading(false);
  }, [current, fetchMaterials]);

  function openPublishModal(name: string) {
    setPubTarget(name);
    setPubTitle("");
    setPubDesc("");
    setPubTags("");
    setPubStatement(0);
    setPubCover(null);
    setPubCoverPreview(null);
    setPubProgress(null);
  }

  function handleCoverSelect(file: File | null) {
    if (pubCoverPreview) URL.revokeObjectURL(pubCoverPreview);
    if (file) {
      setPubCover(file);
      setPubCoverPreview(URL.createObjectURL(file));
    } else {
      setPubCover(null);
      setPubCoverPreview(null);
    }
  }

  async function doPub() {
    if (!current || !pubTarget) return;
    const targetName = pubTarget;
    setPublishing(true);
    setPubProgress(null);

    const fd = new FormData();
    if (pubTitle.trim()) fd.append("title", pubTitle.trim());
    if (pubDesc.trim()) fd.append("desc", pubDesc.trim());
    if (pubTags.trim()) fd.append("tags", pubTags.trim());
    fd.append("uploadStatement", String(pubStatement));
    if (pubCover) fd.append("cover", pubCover);
    fd.append("stream", "1");

    let success = false;
    try {
      const resp = await fetch(`/api/publish/${current}/${encodeURIComponent(targetName)}`, {
        method: "POST",
        body: fd,
      });

      if (resp.headers.get("content-type")?.includes("text/event-stream")) {
        const reader = resp.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finished = false;

        if (reader) {
          while (!finished) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              if (finished) break;
              const dataMatch = line.match(/^data: (.+)$/m);
              if (!dataMatch) continue;
              try {
                const data = JSON.parse(dataMatch[1]);
                if (data.type === "progress") {
                  setPubProgress(data);
                  if (data.stage === "error") {
                    toast(data.error || "发布失败", false);
                    finished = true;
                  }
                } else if (data.type === "result") {
                  if (data.success) {
                    toast(`已发布: ${targetName}`);
                    success = true;
                  } else {
                    toast(data.error || "发布失败", false);
                  }
                  finished = true;
                } else if (data.type === "error") {
                  toast(data.error || "发布异常", false);
                  finished = true;
                }
              } catch { /* skip malformed */ }
            }
          }
          reader.cancel().catch(() => {});
        }
      } else {
        const data = await resp.json();
        if (data.success) {
          toast(`已发布: ${targetName}`);
          success = true;
        } else {
          toast(data.error || "发布失败", false);
        }
      }
    } catch (e) {
      toast(String(e), false);
    }
    setPublishing(false);
    setPubProgress(null);
    setPubTarget(null);
    if (success) await fetchMaterials();
  }

  function openMultiPublishModal() {
    if (!pending.length) {
      toast("没有待发布的素材", false);
      return;
    }
    const smallFiles = pending.filter((m) => m.size_mb < SMALL_FILE_MAX_MB);
    if (!smallFiles.length) {
      toast(`所有待发布素材均超过 ${SMALL_FILE_MAX_MB}MB 限制，无法使用多账号发布`, false);
      return;
    }
    setMultiFile(smallFiles[0].name);
    setMultiAccounts(new Set(accounts.map((a) => a.code)));
    setMultiTitle("");
    setMultiDesc("");
    setMultiTags("");
    setMultiStatement(0);
    setMultiResults(null);
    setMultiOpen(true);
  }

  function toggleMultiAccount(code: string) {
    setMultiAccounts((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  function closeMultiModal() {
    setMultiOpen(false);
    setMultiResults(null);
    setMultiProgress({ done: 0, total: 0, ok: 0, fail: 0 });
  }

  async function doMultiPublish() {
    if (!current || !multiFile) return;
    const mat = materials.find((m) => m.name === multiFile);
    if (!mat) { toast("素材不存在", false); return; }
    if (mat.size_mb >= SMALL_FILE_MAX_MB) {
      toast(`文件超过 ${SMALL_FILE_MAX_MB}MB，多账号发布仅支持小文件`, false);
      return;
    }
    const targets = Array.from(multiAccounts);
    if (!targets.length) { toast("请至少选择一个账号", false); return; }

    setMultiPublishing(true);
    setMultiProgress({ done: 0, total: targets.length, ok: 0, fail: 0 });
    setMultiResults(null);

    try {
      const d = await api<{
        results: Array<{ account: string; success: boolean; error?: string }>;
        summary: { ok: number; fail: number };
      }>(`/api/publish-multi/${current}/${encodeURIComponent(multiFile)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accounts: targets,
          title: multiTitle.trim() || undefined,
          desc: multiDesc.trim() || undefined,
          tags: multiTags.trim() || undefined,
          uploadStatement: multiStatement,
        }),
      });

      setMultiProgress({
        done: d.results.length,
        total: d.results.length,
        ok: d.summary.ok,
        fail: d.summary.fail,
      });

      setMultiResults(d.results.map((r) => ({
        ...r,
        accountName: accounts.find((a) => a.code === r.account)?.name || r.account,
      })));

      if (d.summary.fail > 0) {
        toast(`${d.summary.ok} 个账号发布成功，${d.summary.fail} 个失败`, d.summary.ok > 0);
      } else {
        toast(`已向 ${d.summary.ok} 个账号发布`);
      }
      await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setMultiPublishing(false);
  }

  async function doPubAll() {
    if (!current) return;
    const total = pending.length;
    setBatching(true);
    setBatchProgress({ done: 0, total, ok: 0, fail: 0 });

    let ok = 0;
    let fail = 0;

    for (const m of pending) {
      setBatchCurrentFile(m.name);
      try {
        const fd = new FormData();
        await api(`/api/publish/${current}/${encodeURIComponent(m.name)}`, {
          method: "POST", body: fd,
        });
        ok++;
      } catch {
        fail++;
      }
      setBatchProgress({ done: ok + fail, total, ok, fail });
    }

    toast(`${ok} 成功${fail ? `，${fail} 失败` : ""}`);
    setBatchOpen(false);
    setBatching(false);
    setBatchProgress({ done: 0, total: 0, ok: 0, fail: 0 });
    setBatchCurrentFile("");
    await fetchMaterials();
  }

  async function rePub(name: string) {
    if (!current) return;
    const ok = await confirm({
      title: "重新发布",
      message: `确定重新发布「${name}」？\n将清除该文件的旧发布记录，重新发布到平台。`,
      confirmText: "重新发布",
    });
    if (!ok) return;
    try {
      await api(`/api/republish/${current}/${encodeURIComponent(name)}`, { method: "POST" });
      toast("已重置，可重新发布");
      await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
  }

  async function delMat(name: string) {
    if (!current) return;
    const ok = await confirm({
      title: "删除素材",
      message: `确定删除本地素材「${name}」？\n文件将从磁盘中永久移除，此操作不可恢复。`,
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    setDeletingMat(name);
    try {
      await api(`/api/materials/${current}/${encodeURIComponent(name)}`, { method: "DELETE" });
      toast("已删除");
      await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setDeletingMat(null);
  }

  async function resetState() {
    if (!current) return;
    const ok = await confirm({
      title: "同步远端状态",
      message: "将从爱奇艺平台获取该账号所有视频（含审核中、已发布、审核失败），并与本地素材进行匹配同步。\n\n同步后本地素材将准确反映远端实际状态（已发布/审核中/审核失败/待发布）。素材文件不会被删除。",
      confirmText: "开始同步",
    });
    if (!ok) return;
    setResetting(true);
    try {
      const d = await api<{ synced: number; cleared: number; remoteCount: number }>(
        `/api/materials/${current}/reset`,
        { method: "POST" },
      );
      toast(`同步完成: 远端 ${d.remoteCount} 个视频，匹配到 ${d.synced} 个本地素材（含审核中）`);
      await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setResetting(false);
  }

  const pubTargetMat = pubTarget ? materials.find((m) => m.name === pubTarget) : null;

  return (
    <>
      {/* Directory Info */}
      {acct && (
        <div className={`flex items-center gap-2 mb-3 px-3.5 py-2 rounded-[10px] border text-[12px] ${dirOk ? "border-bd bg-c1 text-t2" : "border-dg/30 bg-dg1 text-dg"}`}>
          <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <path d="M1.75 1A1.75 1.75 0 000 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0016 13.25v-8.5A1.75 1.75 0 0014.25 3H7.5a.25.25 0 01-.2-.1l-.9-1.2c-.33-.44-.85-.7-1.4-.7z" />
          </svg>
          <span className="truncate flex-1" title={acct.watch_dir}>
            {acct.watch_dir || "未绑定目录"}
          </span>
          {dirOk && <span className="text-[10px] text-t2 whitespace-nowrap">自动扫描</span>}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        <div className="bg-c1 border border-bd rounded-[10px] p-4 flex flex-col justify-center">
          <div className="text-[11px] text-t2 font-medium mb-1">素材总数</div>
          <div className="text-2xl font-bold tabular-nums tracking-tight">{materials.length}</div>
        </div>
        <div className="bg-c1 border border-bd rounded-[10px] p-4 flex flex-col justify-center">
          <div className="text-[11px] text-t2 font-medium mb-1">已发布</div>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-ac">{materials.filter((m) => m.status === "published").length}</div>
        </div>
        <div className="bg-c1 border border-bd rounded-[10px] p-4 flex flex-col justify-center">
          <div className="text-[11px] text-t2 font-medium mb-1">处理中</div>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-blue-600 dark:text-blue-400">{materials.filter((m) => m.status === "reviewing" || m.status === "publishing").length}</div>
        </div>
        <div className="bg-c1 border border-bd rounded-[10px] p-4 flex flex-col justify-center">
          <div className="text-[11px] text-t2 font-medium mb-1">待发布</div>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-wn">{pending.length}</div>
        </div>
      </div>

      {/* Panel */}
      <div className="bg-c1 border border-bd rounded-[10px] overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-bd">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => setFileTab("dir")}
              className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-all duration-150 cursor-pointer
                ${fileTab === "dir" ? "bg-t0 text-c0 shadow-sm" : "text-t2 hover:text-t0 hover:bg-c2"}`}
            >
              绑定目录
            </button>
            <button
              onClick={() => setFileTab("upload")}
              className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-all duration-150 cursor-pointer
                ${fileTab === "upload" ? "bg-t0 text-c0 shadow-sm" : "text-t2 hover:text-t0 hover:bg-c2"}`}
            >
              自定义上传
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={fetchMaterials}
              disabled={loading}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5"
            >
              {loading ? <Spinner /> : null}
              刷新
            </button>
            <button
              onClick={resetState}
              disabled={resetting}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t1 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5"
            >
              {resetting ? <><Spinner /> 同步中</> : "同步状态"}
            </button>
            <button
              onClick={openMultiPublishModal}
              disabled={!pending.length}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 disabled:opacity-30"
              title="同一素材发布到多个账号（小文件、无自定义封面）"
            >
              多账号发布
            </button>
            <button
              onClick={() => {
                if (!pending.length) { toast("没有待发布的素材", false); return; }
                setBatchOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150"
            >
              一键发布
            </button>
          </div>
        </div>

        {/* Upload Tab Content */}
        {fileTab === "upload" && (
          <>
            <div
              className={`border border-dashed m-2.5 rounded-[10px] p-6 text-center cursor-pointer transition-all duration-150
                ${dragging ? "border-ac2 bg-ac1 text-ac" : "border-bd text-t2 hover:border-ac2 hover:bg-ac1 hover:text-ac"}
              `}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}
            >
              {uploading ? (
                <span className="flex items-center justify-center gap-2"><Spinner /> 上传中...</span>
              ) : (
                <>
                  <p className="text-xs">拖拽视频文件到此处，或点击选择</p>
                  <p className="text-[10px] opacity-50 mt-0.5">MP4 / MOV / AVI / MKV / FLV / WMV</p>
                  <p className="text-[10px] opacity-40 mt-1">文件将保存到绑定目录中</p>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="video/*"
              className="hidden"
              onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }}
            />
          </>
        )}

        {/* Directory Tab - show file hint */}
        {fileTab === "dir" && materials.length === 0 && (
          <div className="text-center py-8 text-t2 text-xs">
            {dirOk
              ? "绑定目录中暂无视频文件"
              : "请先绑定有效的素材目录"}
          </div>
        )}

        {/* File Table */}
        {materials.length > 0 && (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">文件名</th>
                <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">大小</th>
                <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider">状态</th>
                <th className="text-left px-3.5 py-2 text-[10px] font-medium text-t2 uppercase tracking-wider w-52">操作</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.name} className="hover:bg-c2 transition-colors duration-150">
                  <td className="px-3.5 py-2 text-xs border-t border-bd max-w-60 overflow-hidden text-ellipsis whitespace-nowrap" title={m.name}>{m.name}</td>
                  <td className="px-3.5 py-2 text-xs border-t border-bd text-t2 tabular-nums">{fmtSize(m.size)}</td>
                  <td className="px-3.5 py-2 text-xs border-t border-bd">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium tracking-wide ${STATUS_LABELS[m.status]?.className || "bg-wn1 text-wn"}`}>
                      {STATUS_LABELS[m.status]?.label || "未知"}
                    </span>
                  </td>
                  <td className="px-3.5 py-2 text-xs border-t border-bd">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      {m.status === "published" ? (
                        <button
                          onClick={() => rePub(m.name)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150"
                        >
                          重发
                        </button>
                      ) : m.status === "reviewing" || m.status === "publishing" ? (
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-medium text-t2 select-none">
                          等待平台处理
                        </span>
                      ) : m.status === "failed" ? (
                        <button
                          onClick={() => openPublishModal(m.name)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-wn cursor-pointer hover:bg-wn1/50 hover:border-wn/30 transition-all duration-150"
                        >
                          重新发布
                        </button>
                      ) : (
                        <button
                          onClick={() => openPublishModal(m.name)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150"
                        >
                          发布
                        </button>
                      )}
                      <button
                        onClick={() => delMat(m.name)}
                        disabled={deletingMat === m.name}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-dg cursor-pointer hover:bg-dg1 hover:border-dg/50 transition-all duration-150 disabled:opacity-30 flex items-center gap-1"
                      >
                        {deletingMat === m.name ? <><Spinner /> 删除中</> : "删除"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Publish Modal */}
      <Modal
        open={!!pubTarget}
        onClose={() => { if (!publishing) setPubTarget(null); }}
        title="发布视频"
        footer={
          publishing ? undefined : (
            <>
              <button onClick={() => setPubTarget(null)} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
              <button onClick={doPub} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150 flex items-center gap-1.5">
                发布
              </button>
            </>
          )
        }
      >
        {publishing && pubProgress ? (
          <div className="py-3">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1">
                <div className="flex justify-between items-baseline mb-1.5">
                  <span className="text-xs font-medium text-t0">
                    {STAGE_LABELS[pubProgress.stage] || pubProgress.stageLabel}
                  </span>
                  <span className="text-[11px] tabular-nums text-t2">
                    {pubProgress.percent}%
                  </span>
                </div>
                <div className="w-full h-2.5 bg-c2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      pubProgress.stage === "error" ? "bg-dg" : "bg-ac"
                    }`}
                    style={{ width: `${pubProgress.percent}%` }}
                  />
                </div>
              </div>
            </div>
            {pubProgress.stage === "uploading" && (
              <div className="flex gap-4 text-[10px] text-t2">
                <span className="tabular-nums">{fmtSpeed(pubProgress.speed)}</span>
                <span className="tabular-nums">{fmtSize(pubProgress.bytesUploaded)} / {fmtSize(pubProgress.bytesTotal)}</span>
                <span className="tabular-nums">
                  分片 {pubProgress.chunksDone}/{pubProgress.chunksTotal}
                </span>
                {pubProgress.eta > 0 && (
                  <span className="tabular-nums">
                    预计 {fmtEta(pubProgress.eta)}
                  </span>
                )}
              </div>
            )}
            {pubProgress.stage === "error" && (
              <p className="text-[11px] text-dg mt-1">{pubProgress.error}</p>
            )}
            <p className="text-[10px] text-t2 mt-3">发布过程中请勿关闭窗口</p>
          </div>
        ) : publishing ? (
          <div className="flex items-center justify-center py-8 gap-2">
            <Spinner />
            <span className="text-xs text-t2">正在发布...</span>
          </div>
        ) : (
          <>
            <Field label="文件">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-bd bg-c2 text-[13px] text-t2">
                <span className="truncate flex-1">{pubTarget}</span>
                {pubTargetMat && (
                  <span className="text-[10px] text-t2 flex-shrink-0 tabular-nums">{fmtSize(pubTargetMat.size)}</span>
                )}
              </div>
            </Field>
            <Field label="标题">
              <input value={pubTitle} onChange={(e) => setPubTitle(e.target.value)} placeholder="留空使用文件名" />
            </Field>
            <Field label="简介">
              <textarea value={pubDesc} onChange={(e) => setPubDesc(e.target.value)} placeholder="可选" rows={2} />
            </Field>
            <Field label="标签">
              <input value={pubTags} onChange={(e) => setPubTags(e.target.value)} placeholder="多个标签用逗号分隔，可选" />
            </Field>
            <Field label="创作声明">
              <div className="flex gap-2 flex-wrap">
                {UPLOAD_STATEMENTS.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setPubStatement(s.value)}
                    className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-all duration-150
                      ${pubStatement === s.value
                        ? "border-ac2 bg-ac1 text-ac shadow-sm"
                        : "border-bd bg-c0 text-t2 hover:border-bdh hover:text-t0 hover:bg-c2"
                      }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="封面图">
              <div className="flex items-start gap-3">
                {pubCoverPreview ? (
                  <div className="relative group">
                    <img
                      src={pubCoverPreview}
                      alt="封面预览"
                      className="w-28 h-[72px] object-cover rounded-md border border-bd"
                    />
                    <button
                      onClick={() => handleCoverSelect(null)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-dg text-white text-[10px] flex items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      x
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => coverRef.current?.click()}
                    className="w-28 h-[72px] rounded-md border border-dashed border-bd bg-c2 text-t2 text-[11px] flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-ac2 hover:text-ac transition-all duration-150"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                    选择封面
                  </button>
                )}
                <p className="text-[10px] text-t2 pt-1 leading-relaxed">
                  可选，留空将使用平台自动截图。<br />
                  建议比例 16:9，JPG/PNG 格式。
                </p>
                <input
                  ref={coverRef}
                  type="file"
                  accept="image/jpeg,image/png,image/jpg"
                  className="hidden"
                  onChange={(e) => { handleCoverSelect(e.target.files?.[0] || null); e.target.value = ""; }}
                />
              </div>
            </Field>
          </>
        )}
      </Modal>

      {/* Multi-Account Publish Modal */}
      <Modal
        open={multiOpen}
        onClose={() => { if (!multiPublishing) closeMultiModal(); }}
        title="多账号同时发布"
        footer={
          multiResults ? (
            <button onClick={closeMultiModal} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150">
              完成
            </button>
          ) : multiPublishing ? undefined : (
            <>
              <button onClick={closeMultiModal} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
              <button
                onClick={doMultiPublish}
                disabled={!multiAccounts.size}
                className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150 disabled:opacity-30"
              >
                开始发布
              </button>
            </>
          )
        }
      >
        {multiResults ? (
          <div className="py-1">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-t0">发布结果</span>
              <span className="text-[11px] tabular-nums">
                <span className="text-ac">{multiResults.filter((r) => r.success).length} 成功</span>
                {multiResults.some((r) => !r.success) && (
                  <span className="text-dg ml-2">{multiResults.filter((r) => !r.success).length} 失败</span>
                )}
              </span>
            </div>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {multiResults.map((r) => (
                <div key={r.account} className="flex items-start gap-2 text-[12px] px-1">
                  <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5 ${r.success ? "bg-ac" : "bg-dg"}`} />
                  <div className="min-w-0 flex-1">
                    <span className="text-t0 font-medium">{r.accountName}</span>
                    {r.error && <p className="text-[10px] text-dg mt-0.5 break-all">{r.error}</p>}
                  </div>
                  <span className={`text-[10px] flex-shrink-0 ${r.success ? "text-ac" : "text-dg"}`}>
                    {r.success ? "成功" : "失败"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : multiPublishing ? (
          <div className="py-2">
            <div className="flex items-center justify-center gap-2 mb-3">
              <Spinner />
              <span className="text-xs text-t1">正在向各账号发布，请勿关闭窗口...</span>
            </div>
            <div className="w-full h-2 bg-c2 rounded-full overflow-hidden">
              <div
                className="h-full bg-ac rounded-full transition-[width] duration-300"
                style={{ width: multiProgress.total ? `${(multiProgress.done / multiProgress.total) * 100}%` : "0%" }}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 flex gap-2.5 px-3 py-2.5 rounded-lg border border-wn/20 bg-wn1/40 text-[11px] text-wn leading-relaxed">
              <svg className="w-4 h-4 flex-shrink-0 mt-px" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm-.75 4a.75.75 0 011.5 0v3.5a.75.75 0 01-1.5 0V5zm.75 6.5a.75.75 0 100-1.5.75.75 0 000 1.5z" />
              </svg>
              <span>
                仅支持<strong>非大文件</strong>（小于 {SMALL_FILE_MAX_MB}MB）且<strong>不设置自定义封面</strong>的快速上传。将使用当前账号目录中的素材，按各账号标题前缀分别发布。
              </span>
            </div>
            <Field label="选择素材">
              <select
                value={multiFile}
                onChange={(e) => setMultiFile(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-bd bg-c0 text-t0 text-[13px] outline-none cursor-pointer transition-all duration-150 focus:border-ring focus:ring-1 focus:ring-ring appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat"
                style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='%2371717a' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 6l4 4 4-4'/%3E%3C/svg%3E")` }}
              >
                {pending
                  .filter((m) => m.size_mb < SMALL_FILE_MAX_MB)
                  .map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} ({fmtSize(m.size)})
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="标题">
              <input value={multiTitle} onChange={(e) => setMultiTitle(e.target.value)} placeholder="留空使用文件名（各账号会自动加标题前缀）" />
            </Field>
            <Field label="简介">
              <textarea value={multiDesc} onChange={(e) => setMultiDesc(e.target.value)} placeholder="可选" rows={2} />
            </Field>
            <Field label="标签">
              <input value={multiTags} onChange={(e) => setMultiTags(e.target.value)} placeholder="多个标签用逗号分隔，可选" />
            </Field>
            <Field label="创作声明">
              <div className="flex gap-2 flex-wrap">
                {UPLOAD_STATEMENTS.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setMultiStatement(s.value)}
                    className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-all duration-150
                      ${multiStatement === s.value
                        ? "border-ac2 bg-ac1 text-ac shadow-sm"
                        : "border-bd bg-c0 text-t2 hover:border-bdh hover:text-t0 hover:bg-c2"
                      }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="发布到账号">
              <div className="rounded-lg border border-bd overflow-hidden divide-y divide-bd max-h-48 overflow-y-auto">
                {accounts.map((a) => {
                  const checked = multiAccounts.has(a.code);
                  return (
                    <label
                      key={a.code}
                      className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors duration-150
                        ${checked ? "bg-ac1" : "hover:bg-c2"}`}
                    >
                      <span className={`flex-shrink-0 w-4 h-4 rounded flex items-center justify-center border transition-all duration-150
                        ${checked ? "bg-ac border-ac" : "border-t2/40 bg-c0"}`}>
                        {checked && (
                          <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2.5 6L5 8.5L9.5 3.5" />
                          </svg>
                        )}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMultiAccount(a.code)}
                        className="sr-only"
                      />
                      <span className="flex-1 min-w-0 text-[12px] text-t0 font-medium truncate">{a.name}</span>
                      <span className="text-[10px] text-t2 tabular-nums flex-shrink-0 font-mono">{a.code}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
          </>
        )}
      </Modal>

      {/* Batch Modal */}
      <Modal
        open={batchOpen}
        onClose={() => { if (!batching) setBatchOpen(false); }}
        title="批量发布"
        footer={
          batching ? undefined : (
            <>
              <button onClick={() => setBatchOpen(false)} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
              <button onClick={doPubAll} className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150 flex items-center gap-1.5">
                确认发布
              </button>
            </>
          )
        }
      >
        {batching ? (
          <div className="py-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-t1">
                正在发布... {batchProgress.done}/{batchProgress.total}
              </span>
              <span className="text-[11px] tabular-nums">
                <span className="text-ac">{batchProgress.ok} 成功</span>
                {batchProgress.fail > 0 && <span className="text-dg ml-2">{batchProgress.fail} 失败</span>}
              </span>
            </div>
            <div className="w-full h-2 bg-c2 rounded-full overflow-hidden">
              <div
                className="h-full bg-ac rounded-full transition-[width] duration-300"
                style={{ width: batchProgress.total ? `${(batchProgress.done / batchProgress.total) * 100}%` : "0%" }}
              />
            </div>
            {batchCurrentFile && (
              <p className="text-[10px] text-t2 mt-2 truncate">
                当前: {batchCurrentFile}
              </p>
            )}
            <p className="text-[10px] text-t2 mt-1">
              发布过程中请勿关闭窗口
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs text-t1 mb-2">
              将要发布以下 <strong className="text-ac">{pending.length}</strong> 个未发布素材:
            </p>
            <div className="max-h-48 overflow-y-auto text-[11px] text-t2 leading-7">
              {pending.map((m) => (
                <div key={m.name} className="flex justify-between items-center">
                  <span className="truncate mr-2">{m.name}</span>
                  <span className="text-t2 flex-shrink-0">{fmtSize(m.size)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3.5">
      <label className="block text-[11px] text-t2 mb-1.5 font-medium tracking-wide">{label}</label>
      <div className="[&_input]:w-full [&_input]:px-3 [&_input]:py-2 [&_input]:rounded-lg [&_input]:border [&_input]:border-bd [&_input]:bg-c0 [&_input]:text-t0 [&_input]:text-[13px] [&_input]:outline-none [&_input]:transition-all [&_input]:duration-150 [&_input]:placeholder:text-t2/50 focus-within:[&_input]:border-ring focus-within:[&_input]:ring-1 focus-within:[&_input]:ring-ring
        [&_textarea]:w-full [&_textarea]:px-3 [&_textarea]:py-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-bd [&_textarea]:bg-c0 [&_textarea]:text-t0 [&_textarea]:text-[13px] [&_textarea]:outline-none [&_textarea]:transition-all [&_textarea]:duration-150 [&_textarea]:placeholder:text-t2/50 focus-within:[&_textarea]:border-ring focus-within:[&_textarea]:ring-1 focus-within:[&_textarea]:ring-ring [&_textarea]:resize-y [&_textarea]:font-[inherit]">
        {children}
      </div>
    </div>
  );
}
