"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Modal from "./Modal";
import { api } from "@/lib/api";
import { toast } from "./Toast";
import { useStore } from "@/lib/store";
import Spinner from "./Spinner";
import { useConfirm } from "./ConfirmModal";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-2.5">
      <label className="block text-[11px] text-t2 mb-1 font-medium">{label}</label>
      <div className="[&_input]:w-full [&_input]:px-3 [&_input]:py-2 [&_input]:rounded-md [&_input]:border [&_input]:border-bd [&_input]:bg-c0 [&_input]:text-t0 [&_input]:text-[13px] [&_input]:outline-none [&_input]:transition-all [&_input]:duration-150 focus-within:[&_input]:border-ring focus-within:[&_input]:ring-1 focus-within:[&_input]:ring-ring
        [&_select]:w-full [&_select]:px-3 [&_select]:py-2 [&_select]:rounded-md [&_select]:border [&_select]:border-bd [&_select]:bg-c0 [&_select]:text-t0 [&_select]:text-[13px] [&_select]:outline-none [&_select]:cursor-pointer focus-within:[&_select]:border-ring focus-within:[&_select]:ring-1 focus-within:[&_select]:ring-ring">
        {children}
      </div>
      {hint && <p className="text-[10px] text-t2 mt-0.5">{hint}</p>}
    </div>
  );
}

function fmtSize(b: number) {
  if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
  if (b < 1073741824) return (b / 1048576).toFixed(1) + " MB";
  return (b / 1073741824).toFixed(2) + " GB";
}

// ═══ Directory Picker (with create-folder capability) ═══

interface BrowseEntry { name: string; path: string }
interface BrowseResult { current: string; parent: string | null; dirs: BrowseEntry[] }

function DirPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [browsePath, setBrowsePath] = useState(value || "");
  const [dirs, setDirs] = useState<BrowseEntry[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [mkdirLoading, setMkdirLoading] = useState(false);

  const browse = useCallback(async (p?: string) => {
    setLoading(true);
    try {
      const param = p ? `?path=${encodeURIComponent(p)}` : "";
      const d = await api<BrowseResult>(`/api/browse${param}`);
      setDirs(d.dirs);
      setCurrentPath(d.current);
      setParentPath(d.parent);
      setBrowsePath(d.current);
    } catch (e) {
      toast(String(e), false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) browse(value || undefined);
  }, [open, value, browse]);

  function confirmDir() {
    onChange(browsePath);
    setOpen(false);
  }

  async function createFolder() {
    if (!newFolderName.trim() || !currentPath) return;
    setMkdirLoading(true);
    try {
      await api("/api/browse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: currentPath, name: newFolderName.trim() }),
      });
      toast(`已创建: ${newFolderName.trim()}`);
      setNewFolderName("");
      setCreating(false);
      await browse(currentPath);
    } catch (e) {
      toast(String(e), false);
    }
    setMkdirLoading(false);
  }

  return (
    <>
      <div className="flex gap-1.5">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/path/to/videos"
          className="flex-1"
        />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="px-2.5 py-1.5 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch hover:border-bdh transition-all duration-150 whitespace-nowrap"
        >
          浏览
        </button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="选择目录"
        footer={
          <>
            <button onClick={() => setOpen(false)} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
            <button onClick={confirmDir} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150">选择此目录</button>
          </>
        }
      >
        <div className="mb-2">
          <div className="flex items-center gap-1.5 mb-2">
            <input
              value={browsePath}
              onChange={(e) => setBrowsePath(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") browse(browsePath); }}
              className="flex-1 px-2.5 py-1.5 rounded-md border border-bd bg-c0 text-t0 text-[12px] outline-none"
              placeholder="输入路径后回车"
            />
            <button
              onClick={() => browse(browsePath)}
              className="px-2.5 py-1.5 rounded-md text-[11px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150"
            >
              前往
            </button>
          </div>
          <div className="text-[10px] text-t2 truncate" title={currentPath}>
            当前: {currentPath}
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto border border-bd rounded-md bg-c0">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Spinner /></div>
          ) : (
            <>
              {parentPath && (
                <button
                  onClick={() => browse(parentPath)}
                  className="w-full text-left px-3 py-1.5 text-[12px] text-ac hover:bg-c2 transition-colors duration-100 border-b border-bd cursor-pointer"
                >
                  ← 上级目录
                </button>
              )}
              {dirs.length === 0 ? (
                <div className="text-center py-4 text-t2 text-[11px]">无子目录</div>
              ) : (
                dirs.map((d) => (
                  <button
                    key={d.path}
                    onClick={() => browse(d.path)}
                    className="w-full text-left px-3 py-1.5 text-[12px] text-t0 hover:bg-c2 transition-colors duration-100 border-b border-bd last:border-b-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <svg className="w-3.5 h-3.5 text-t2 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M1.75 1A1.75 1.75 0 000 2.75v10.5C0 14.216.784 15 1.75 15h12.5A1.75 1.75 0 0016 13.25v-8.5A1.75 1.75 0 0014.25 3H7.5a.25.25 0 01-.2-.1l-.9-1.2c-.33-.44-.85-.7-1.4-.7z" />
                    </svg>
                    <span className="truncate">{d.name}</span>
                  </button>
                ))
              )}
            </>
          )}
        </div>

        <div className="mt-2">
          {creating ? (
            <div className="flex items-center gap-1.5">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createFolder();
                  if (e.key === "Escape") { setCreating(false); setNewFolderName(""); }
                }}
                className="flex-1 px-2.5 py-1.5 rounded-md border border-bd bg-c0 text-t0 text-[12px] outline-none"
                placeholder="文件夹名称"
                autoFocus
                disabled={mkdirLoading}
              />
              <button
                onClick={createFolder}
                disabled={mkdirLoading}
                className="px-2.5 py-1.5 rounded-md text-[11px] font-medium border border-ac/30 bg-ac1 text-ac cursor-pointer hover:bg-ac hover:text-white transition-all duration-150 disabled:opacity-30 flex items-center gap-1"
              >
                {mkdirLoading ? <Spinner /> : null}
                创建
              </button>
              <button
                onClick={() => { setCreating(false); setNewFolderName(""); }}
                className="px-2.5 py-1.5 rounded-md text-[11px] font-medium border border-bd bg-c1 text-t2 cursor-pointer hover:bg-c2 transition-all duration-150"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => setCreating(true)}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-[11px] text-t2 hover:bg-c2 hover:text-t0 cursor-pointer transition-colors duration-100 border-0 bg-transparent"
            >
              + 在当前目录新建文件夹
            </button>
          )}
        </div>
      </Modal>
    </>
  );
}

// ═══ Add Account ═══

export function AddAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fetchAccounts = useStore((s) => s.fetchAccounts);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [watchDir, setWatchDir] = useState("");
  const [category, setCategory] = useState("娱乐");
  const [tags, setTags] = useState("原创");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!code.trim() || !token.trim()) { toast("请填写账号代码和 Token", false); return; }
    if (!watchDir.trim()) { toast("请指定素材目录路径", false); return; }
    setSaving(true);
    const fd = new FormData();
    fd.append("code", code.trim());
    fd.append("name", name.trim() || code.trim());
    fd.append("token", token.trim());
    fd.append("watch_dir", watchDir.trim());
    fd.append("category", category.trim());
    fd.append("tags", tags.trim());
    try {
      await api("/api/accounts", { method: "POST", body: fd });
      toast("账号已添加");
      onClose();
      setCode(""); setName(""); setToken(""); setWatchDir("");
      await fetchAccounts();
    } catch (e) {
      toast(String(e), false);
    }
    setSaving(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="添加账号"
      footer={
        <>
          <button onClick={onClose} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
          <button onClick={submit} disabled={saving} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5">
            {saving ? <><Spinner /> 添加中</> : "添加"}
          </button>
        </>
      }
    >
      <Field label="账号代码" hint="唯一标识，创建后不可修改"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="英文/数字" /></Field>
      <Field label="名称"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="显示名称" /></Field>
      <Field label="API Token"><input value={token} onChange={(e) => setToken(e.target.value)} type="password" placeholder="从爱奇艺号开放平台获取" /></Field>
      <Field label="素材目录" hint="该账号关联的本地视频文件夹，新增文件将自动识别">
        <DirPicker value={watchDir} onChange={setWatchDir} />
      </Field>
      <Field label="默认分类"><input value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
      <Field label="默认标签"><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="逗号分隔" /></Field>
    </Modal>
  );
}

// ═══ Edit Account (2-column layout with directory & upload management) ═══

interface EditData {
  code: string;
  name: string;
  token_masked: string;
  watch_dir: string;
  dir_status: { exists: boolean; readable: boolean; fileCount: number } | null;
  default_category: string;
  default_tags: string[];
  default_title_prefix: string;
}

interface FileSummary {
  name: string;
  size: number;
  published: boolean;
}

export function EditAccountModal({
  open,
  onClose,
  editCode,
}: {
  open: boolean;
  onClose: () => void;
  editCode: string | null;
}) {
  const fetchAccounts = useStore((s) => s.fetchAccounts);
  const fetchMaterials = useStore((s) => s.fetchMaterials);
  const current = useStore((s) => s.current);
  const confirmDialog = useConfirm();

  const [data, setData] = useState<EditData | null>(null);
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [tokenMasked, setTokenMasked] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [watchDir, setWatchDir] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState("");
  const [prefix, setPrefix] = useState("");
  const [saving, setSaving] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editFiles, setEditFiles] = useState<FileSummary[]>([]);

  useEffect(() => {
    if (open && editCode) {
      api<EditData>(`/api/accounts/${editCode}`).then((d) => {
        setData(d);
        setName(d.name);
        setToken("");
        setTokenMasked(d.token_masked);
        setShowToken(false);
        setWatchDir(d.watch_dir);
        setCategory(d.default_category);
        setTags(d.default_tags.join(", "));
        setPrefix(d.default_title_prefix);
      });
      loadFiles(editCode);
    }
  }, [open, editCode]);

  async function loadFiles(code: string) {
    try {
      const d = await api<{ materials: FileSummary[] }>(`/api/materials/${code}`);
      setEditFiles(d.materials || []);
    } catch {
      setEditFiles([]);
    }
  }

  async function uploadFiles(files: FileList) {
    if (!editCode || !files.length) return;
    setUploading(true);
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("files", f);
    try {
      const d = await api<{ count: number; skipped: string[] }>(
        `/api/materials/${editCode}/upload`,
        { method: "POST", body: fd },
      );
      let msg = `已上传 ${d.count} 个文件`;
      if (d.skipped?.length) msg += `，${d.skipped.length} 个格式不支持`;
      toast(msg);
      await loadFiles(editCode);
      await fetchAccounts();
      if (editCode === current) await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setUploading(false);
  }

  const dirChanged = data != null && watchDir !== data.watch_dir;

  async function save() {
    if (!editCode) return;
    setSaving(true);
    const fd = new FormData();
    fd.append("name", name.trim());
    if (token.trim()) fd.append("token", token.trim());
    if (watchDir.trim()) fd.append("watch_dir", watchDir.trim());
    fd.append("category", category.trim());
    fd.append("tags", tags.trim());
    fd.append("title_prefix", prefix.trim());
    try {
      await api(`/api/accounts/${editCode}`, { method: "PUT", body: fd });
      toast("已保存");
      closeModal();
      await fetchAccounts();
      if (editCode === current) await fetchMaterials();
    } catch (e) {
      toast(String(e), false);
    }
    setSaving(false);
  }

  async function del() {
    if (!editCode) return;
    const ok = await confirmDialog({
      title: "删除账号",
      message: `确定删除账号「${data?.name || editCode}」？\n该账号的所有本地发布记录将被清除，此操作不可恢复。`,
      confirmText: "删除账号",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/accounts/${editCode}`, { method: "DELETE" });
      toast("账号已删除");
      closeModal();
      await fetchAccounts();
    } catch (e) {
      toast(String(e), false);
    }
  }

  function closeModal() {
    onClose();
    setData(null);
    setEditFiles([]);
  }

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="编辑账号"
      maxWidth="720px"
      footer={
        <>
          <button onClick={del} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-dg cursor-pointer hover:bg-dg1 hover:border-dg/50 transition-all duration-150">删除账号</button>
          <div className="flex-1" />
          <button onClick={closeModal} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150">取消</button>
          <button onClick={save} disabled={saving} className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent bg-t0 text-c0 shadow-sm cursor-pointer hover:opacity-90 transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5">
            {saving ? <><Spinner /> 保存中</> : "保存"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-6">
        {/* Left: Account Settings */}
        <div>
          <div className="text-[11px] text-t2 font-medium mb-3 pb-1.5 border-b border-bd">账号信息</div>
          <Field label="账号代码"><input value={editCode || ""} readOnly className="opacity-40" /></Field>
          <Field label="名称"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="API Token" hint="留空则不修改">
            <div className="relative">
              <input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                type={showToken ? "text" : "password"}
                placeholder={tokenMasked || "****"}
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-2 top-1/2 -translate-y-1/2 bg-transparent border-0 text-t2 cursor-pointer text-[11px] p-0.5 hover:text-t0"
              >
                {showToken ? "隐藏" : "显示"}
              </button>
            </div>
          </Field>
          <Field label="默认分类"><input value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
          <Field label="默认标签"><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="逗号分隔" /></Field>
          <Field label="标题前缀"><input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="发布时自动加到标题前" /></Field>
        </div>

        {/* Right: Directory & Files */}
        <div>
          <div className="text-[11px] text-t2 font-medium mb-3 pb-1.5 border-b border-bd">素材目录</div>
          <Field label="绑定目录" hint="修改后将切换到新目录监听">
            <DirPicker value={watchDir} onChange={setWatchDir} />
          </Field>

          {data?.dir_status && (
            <div className="mb-3 px-2.5 py-1.5 rounded-md bg-c2 border border-bd text-[11px] text-t2 flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${data.dir_status.exists && data.dir_status.readable ? "bg-ac" : "bg-dg"}`} />
              {data.dir_status.exists
                ? (data.dir_status.readable
                    ? `可用 - ${data.dir_status.fileCount} 个视频文件`
                    : "无读取权限")
                : "目录不存在"}
            </div>
          )}

          <div className="mb-3">
            <div className="text-[11px] text-t2 font-medium mb-1.5">添加视频到目录</div>
            {dirChanged ? (
              <div className="border border-dashed border-wn/50 rounded-lg p-3 text-center text-[11px] text-wn bg-wn1/50">
                目录路径已修改，请先保存后再上传
              </div>
            ) : (
              <div
                className={`border border-dashed rounded-lg p-3 text-center cursor-pointer transition-all duration-150
                  ${dragging ? "border-ac2 bg-ac1 text-ac" : "border-bd text-t2 hover:border-ac2 hover:text-ac"}
                `}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); uploadFiles(e.dataTransfer.files); }}
              >
                {uploading ? (
                  <span className="flex items-center justify-center gap-2 text-[11px]"><Spinner /> 上传中...</span>
                ) : (
                  <>
                    <p className="text-[11px]">拖拽或点击选择视频文件</p>
                    <p className="text-[10px] opacity-50 mt-0.5">MP4 / MOV / AVI / MKV / FLV / WMV</p>
                  </>
                )}
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="video/*"
              className="hidden"
              onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }}
            />
          </div>

          {editFiles.length > 0 && (
            <div>
              <div className="text-[11px] text-t2 font-medium mb-1.5">
                目录文件 ({editFiles.length})
              </div>
              <div className="max-h-36 overflow-y-auto rounded-md border border-bd bg-c0">
                {editFiles.map((f) => (
                  <div key={f.name} className="flex items-center justify-between px-2.5 py-1.5 text-[11px] border-b border-bd last:border-b-0 hover:bg-c2 transition-colors duration-100">
                    <span className="truncate mr-2 text-t1" title={f.name}>{f.name}</span>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[10px] text-t2 tabular-nums">{fmtSize(f.size)}</span>
                      <span className={`text-[10px] ${f.published ? "text-ac" : "text-wn"}`}>
                        {f.published ? "已发布" : "待发布"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
