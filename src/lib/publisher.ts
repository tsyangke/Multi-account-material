import fs from "fs";
import path from "path";
import crypto from "crypto";
import { SUPPORTED_EXTENSIONS, getAccount, getAccountDir, getSettings } from "./config";
import { markPublished, purgeStaleRecords, getMaterialStatus, type MaterialStatus } from "./state";

const API_BASE = "https://mp-open.iqiyi.com";
const UPLOAD_PUBLISH_URL = `${API_BASE}/mp/creator-open/1.0/video/upload-publish`;
const SPLIT_REQUEST_URL = `${API_BASE}/mp/creator-open/1.0/file/split-upload-request`;
const SPLIT_FINISH_URL = `${API_BASE}/mp/creator-open/1.0/file/split-upload-finish`;
const COVER_UPLOAD_URL = `${API_BASE}/mp/creator-open/1.0/file/small-file-sync-upload`;
const PUBLISH_URL = `${API_BASE}/mp/creator-open/1.0/video/publish`;
const SEARCH_URL = `${API_BASE}/mp/creator-open/1.0/video/search`;
const DELETE_URL = `${API_BASE}/mp/creator-open/1.0/video/delete`;
const DATA_USER_URL = `${API_BASE}/mp/creator-open/1.0/data/user`;
const DATA_VIDEO_URL = `${API_BASE}/mp/creator-open/1.0/data/video`;

const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_CONCURRENT_CHUNKS = 3;

export type PublishStage = "prepare" | "uploading" | "finishing" | "cover" | "publishing" | "done" | "error";

export interface PublishProgress {
  stage: PublishStage;
  stageLabel: string;
  chunksDone: number;
  chunksTotal: number;
  bytesUploaded: number;
  bytesTotal: number;
  percent: number;
  speed: number;
  eta: number;
  error?: string;
}

export type ProgressCallback = (progress: PublishProgress) => void;

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function getFolder(accountCode: string): string | null {
  return getAccountDir(accountCode);
}

function fileExt(filename: string): string {
  return path.extname(filename).replace(".", "").toLowerCase();
}

function md5(data: Buffer): string {
  return crypto.createHash("md5").update(data).digest("hex");
}

async function retryRequest<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 2000,
): Promise<T> {
  const settings = getSettings();
  const maxRetries = settings.retry_count ?? retries;
  let lastErr: Error | null = null;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e as Error;
      if (i < maxRetries - 1) {
        await new Promise((r) => setTimeout(r, delay * (i + 1)));
      }
    }
  }
  throw lastErr;
}

export interface MaterialInfo {
  name: string;
  size: number;
  size_mb: number;
  published: boolean;
  /** 素材的详细发布状态 */
  status: MaterialStatus;
}

export function listMaterials(accountCode: string): MaterialInfo[] {
  const folder = getFolder(accountCode);
  if (!folder) return [];
  if (!fs.existsSync(folder)) return [];

  purgeStaleRecords(accountCode);

  const files: MaterialInfo[] = [];
  for (const name of fs.readdirSync(folder).sort()) {
    const fp = path.join(folder, name);
    try {
      const stat = fs.statSync(fp);
      if (!stat.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;
      const materialStatus = getMaterialStatus(accountCode, name);
      files.push({
        name,
        size: stat.size,
        size_mb: Math.round((stat.size / 1024 / 1024) * 100) / 100,
        published: materialStatus === "published",
        status: materialStatus,
      });
    } catch {
      continue;
    }
  }
  return files;
}

export function getPublishThresholdBytes(): number {
  const settings = getSettings();
  return (settings.file_size_threshold_mb ?? 100) * 1024 * 1024;
}

// ═══ 一步上传发布（小文件） ═══

async function uploadPublishSmall(
  accountCode: string,
  filename: string,
  opts: PublishOptions = {},
  fileOpts?: { filepath: string; skipPublishedCheck?: boolean },
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const { desc = "", onProgress } = opts;
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  const folder = getFolder(accountCode);
  const filepath = fileOpts?.filepath ?? (folder ? path.join(folder, filename) : "");
  if (!filepath || !fs.existsSync(filepath)) return { success: false, error: `文件不存在: ${filename}` };
  if (!fileOpts?.skipPublishedCheck) {
    const status = getMaterialStatus(accountCode, filename);
    if (status === "published") {
      return { success: false, error: `文件已发布过: ${filename}` };
    }
    if (status === "reviewing") {
      return { success: false, error: `文件正在审核中，请勿重复上传: ${filename}` };
    }
    if (status === "publishing") {
      return { success: false, error: `文件正在发布中，请勿重复上传: ${filename}` };
    }
  }

  let videoTitle = opts.title || path.parse(filename).name;
  const prefix = account.default_title_prefix || "";
  if (prefix) videoTitle = `${prefix}${videoTitle}`;

  emitProgress(onProgress, "uploading", "上传发布中");

  const fileBuffer = fs.readFileSync(filepath);
  const formData = new FormData();
  formData.append("video", new Blob([fileBuffer]), filename);
  formData.append("title", videoTitle);
  formData.append("desc", desc);
  formData.append("uploadStatement", String(opts.uploadStatement ?? 0));
  if (opts.tags) formData.append("tags", opts.tags);
  if (opts.categoryId) formData.append("categoryId", opts.categoryId);

  const result = await retryRequest(async () => {
    const resp = await fetch(UPLOAD_PUBLISH_URL, {
      method: "POST",
      headers: authHeader(account.token),
      body: formData,
    });
    return resp.json();
  });

  if (result.code !== 0) {
    emitProgress(onProgress, "error", "上传失败", { error: result.msg });
    return { success: false, error: result.msg || "未知错误" };
  }
  emitProgress(onProgress, "done", "发布完成", { percent: 100 });
  const targetFolder = getFolder(accountCode);
  if (targetFolder && fs.existsSync(path.join(targetFolder, filename))) {
    markPublished(accountCode, filename, result.data, "publishing");
  }
  return { success: true, data: result.data };
}

// ═══ 分片上传 ═══

async function splitUploadRequest(
  token: string,
  filepath: string,
): Promise<Record<string, unknown>> {
  const stat = fs.statSync(filepath);
  const body = new URLSearchParams({
    source: "video",
    fileType: fileExt(path.basename(filepath)),
    fileSize: String(stat.size),
  });
  const resp = await fetch(SPLIT_REQUEST_URL, {
    method: "POST",
    headers: {
      ...authHeader(token),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  return resp.json();
}

async function uploadSingleChunk(
  uploadUrl: string,
  fileId: string,
  filepath: string,
  offset: number,
  chunkSize: number,
): Promise<void> {
  const buf = Buffer.alloc(chunkSize);
  const fd = fs.openSync(filepath, "r");
  try {
    fs.readSync(fd, buf, 0, chunkSize, offset);
  } finally {
    fs.closeSync(fd);
  }

  const end = offset + chunkSize - 1;
  const rangeStr = `${offset}-${end}`;
  const rangeMd5 = md5(buf);

  const url = `${uploadUrl}?file_id=${fileId}&range=${rangeStr}&range_md5=${rangeMd5}`;
  const form = new FormData();
  form.append("file", new Blob([buf]), path.basename(filepath));

  await retryRequest(async () => {
    const resp = await fetch(url, { method: "POST", body: form });
    const result = await resp.json();
    if (result.code !== "A00000") {
      throw new Error(`分片上传失败 range=${rangeStr}: ${JSON.stringify(result)}`);
    }
  }, 3, 3000);
}

interface ChunkTask {
  offset: number;
  size: number;
  index: number;
}

async function splitUploadChunks(
  uploadUrl: string,
  fileId: string,
  filepath: string,
  onProgress?: (chunksDone: number, chunksTotal: number, bytesUploaded: number) => void,
) {
  const stat = fs.statSync(filepath);
  const fileSize = stat.size;
  const settings = getSettings();
  const chunkSize = (settings.chunk_size_mb ?? 4) * 1024 * 1024 || DEFAULT_CHUNK_SIZE;
  const concurrency = settings.upload_concurrency ?? MAX_CONCURRENT_CHUNKS;

  const chunks: ChunkTask[] = [];
  let offset = 0;
  let idx = 0;
  while (offset < fileSize) {
    const size = Math.min(chunkSize, fileSize - offset);
    chunks.push({ offset, size, index: idx++ });
    offset += size;
  }

  let chunksDone = 0;
  let bytesUploaded = 0;

  if (concurrency <= 1) {
    for (const chunk of chunks) {
      await uploadSingleChunk(uploadUrl, fileId, filepath, chunk.offset, chunk.size);
      chunksDone++;
      bytesUploaded += chunk.size;
      onProgress?.(chunksDone, chunks.length, bytesUploaded);
    }
  } else {
    let nextIdx = 0;
    const run = async () => {
      while (nextIdx < chunks.length) {
        const chunk = chunks[nextIdx++];
        await uploadSingleChunk(uploadUrl, fileId, filepath, chunk.offset, chunk.size);
        chunksDone++;
        bytesUploaded += chunk.size;
        onProgress?.(chunksDone, chunks.length, bytesUploaded);
      }
    };
    const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, () => run());
    await Promise.all(workers);
  }
}

async function splitUploadFinish(
  token: string,
  fileId: string,
): Promise<Record<string, unknown>> {
  const body = new URLSearchParams({ fileId });
  const resp = await fetch(SPLIT_FINISH_URL, {
    method: "POST",
    headers: {
      ...authHeader(token),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  return resp.json();
}

async function publishVideo(
  token: string,
  fileId: string,
  title: string,
  desc: string,
  coverFileId?: string,
  tags?: string,
  categoryId?: string,
  uploadStatement?: number,
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = {
    fileId,
    title,
    desc,
    uploadStatement: uploadStatement ?? 0,
  };
  if (coverFileId) payload.coverFileId = coverFileId;
  if (tags) payload.tags = tags;
  if (categoryId) payload.categoryId = categoryId;

  const resp = await fetch(PUBLISH_URL, {
    method: "POST",
    headers: { ...authHeader(token), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return resp.json();
}

export interface PublishOptions {
  title?: string;
  desc?: string;
  coverPath?: string;
  tags?: string;
  categoryId?: string;
  uploadStatement?: number;
  onProgress?: ProgressCallback;
}

function emitProgress(
  cb: ProgressCallback | undefined,
  stage: PublishStage,
  stageLabel: string,
  extra: Partial<PublishProgress> = {},
) {
  cb?.({
    stage,
    stageLabel,
    chunksDone: 0,
    chunksTotal: 0,
    bytesUploaded: 0,
    bytesTotal: 0,
    percent: 0,
    speed: 0,
    eta: 0,
    ...extra,
  });
}

async function uploadPublishLarge(
  accountCode: string,
  filename: string,
  opts: PublishOptions = {},
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const { desc = "", coverPath, tags, categoryId, uploadStatement, onProgress } = opts;
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  const folder = getFolder(accountCode);
  if (!folder) return { success: false, error: `账号 ${accountCode} 未绑定目录` };
  const filepath = path.join(folder, filename);
  if (!fs.existsSync(filepath)) return { success: false, error: `文件不存在: ${filename}` };
  const status = getMaterialStatus(accountCode, filename);
  if (status === "published") return { success: false, error: `文件已发布过: ${filename}` };
  if (status === "reviewing") return { success: false, error: `文件正在审核中，请勿重复上传: ${filename}` };
  if (status === "publishing") return { success: false, error: `文件正在发布中，请勿重复上传: ${filename}` };

  let videoTitle = opts.title || path.parse(filename).name;
  const prefix = account.default_title_prefix || "";
  if (prefix) videoTitle = `${prefix}${videoTitle}`;

  const fileSize = fs.statSync(filepath).size;

  try {
    emitProgress(onProgress, "prepare", "请求上传任务", { bytesTotal: fileSize });

    const reqResult = await retryRequest(() =>
      splitUploadRequest(account.token, filepath),
    ) as { code: number; msg?: string; data: { fileId: string; uploadUrl: string } };

    if (reqResult.code !== 0) {
      emitProgress(onProgress, "error", "请求上传失败", { error: reqResult.msg });
      return { success: false, error: `请求上传失败: ${reqResult.msg}` };
    }

    const { fileId, uploadUrl } = reqResult.data;
    const uploadStart = Date.now();

    await splitUploadChunks(uploadUrl, fileId, filepath, (chunksDone, chunksTotal, bytesUploaded) => {
      const elapsed = (Date.now() - uploadStart) / 1000;
      const speed = elapsed > 0 ? bytesUploaded / elapsed : 0;
      const remaining = fileSize - bytesUploaded;
      const eta = speed > 0 ? remaining / speed : 0;

      emitProgress(onProgress, "uploading", "上传中", {
        chunksDone,
        chunksTotal,
        bytesUploaded,
        bytesTotal: fileSize,
        percent: Math.round((bytesUploaded / fileSize) * 100),
        speed,
        eta,
      });
    });

    emitProgress(onProgress, "finishing", "通知上传完成", { bytesUploaded: fileSize, bytesTotal: fileSize, percent: 100 });

    const finishResult = await retryRequest(() =>
      splitUploadFinish(account.token, fileId),
    ) as { code: number; msg?: string };

    if (finishResult.code !== 0) {
      emitProgress(onProgress, "error", "通知完成失败", { error: finishResult.msg });
      return { success: false, error: `通知完成失败: ${finishResult.msg}` };
    }

    let coverFileId: string | undefined;
    if (coverPath && fs.existsSync(coverPath)) {
      emitProgress(onProgress, "cover", "上传封面图", { bytesUploaded: fileSize, bytesTotal: fileSize, percent: 100 });
      const coverResult = await uploadCoverFile(account.token, coverPath);
      if (coverResult.success && coverResult.fileId) {
        coverFileId = coverResult.fileId;
      }
    }

    emitProgress(onProgress, "publishing", "发布视频", { bytesUploaded: fileSize, bytesTotal: fileSize, percent: 100 });

    const pubResult = await retryRequest(() =>
      publishVideo(account.token, fileId, videoTitle, desc, coverFileId, tags, categoryId, uploadStatement),
    ) as { code: number; msg?: string; data: Record<string, unknown> };

    if (pubResult.code !== 0) {
      emitProgress(onProgress, "error", "发布失败", { error: pubResult.msg });
      return { success: false, error: `发布失败: ${pubResult.msg}` };
    }

    emitProgress(onProgress, "done", "发布完成", { bytesUploaded: fileSize, bytesTotal: fileSize, percent: 100 });
    markPublished(accountCode, filename, pubResult.data, "publishing");
    return { success: true, data: pubResult.data };
  } catch (e) {
    emitProgress(onProgress, "error", "上传异常", { error: String(e) });
    return { success: false, error: String(e) };
  }
}

async function uploadCoverFile(
  token: string,
  coverPath: string,
): Promise<{ success: boolean; fileId?: string }> {
  try {
    const buf = fs.readFileSync(coverPath);
    const form = new FormData();
    form.append("file", new Blob([buf]), path.basename(coverPath));

    const resp = await fetch(COVER_UPLOAD_URL, {
      method: "POST",
      headers: authHeader(token),
      body: form,
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false };
    return { success: true, fileId: result.data?.fileId };
  } catch {
    return { success: false };
  }
}

// ═══ 统一入口 ═══

export async function publishFile(
  accountCode: string,
  filename: string,
  opts: PublishOptions = {},
) {
  const folder = getFolder(accountCode);
  if (!folder) return { success: false, error: `账号 ${accountCode} 未绑定目录` };
  const filepath = path.join(folder, filename);
  if (!fs.existsSync(filepath)) return { success: false, error: `文件不存在: ${filename}` };

  const threshold = getPublishThresholdBytes();
  const stat = fs.statSync(filepath);

  if (stat.size < threshold) {
    return uploadPublishSmall(accountCode, filename, opts);
  }
  return uploadPublishLarge(accountCode, filename, opts);
}

/** 将源账号目录中的素材发布到目标账号（仅小文件、无自定义封面） */
export async function publishFileToAccount(
  targetAccountCode: string,
  sourceAccountCode: string,
  filename: string,
  opts: PublishOptions = {},
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  if (opts.coverPath) return { success: false, error: "多账号发布不支持自定义封面" };

  const target = getAccount(targetAccountCode);
  if (!target) return { success: false, error: `账号 ${targetAccountCode} 未配置` };

  const sourceFolder = getFolder(sourceAccountCode);
  if (!sourceFolder) return { success: false, error: `源账号 ${sourceAccountCode} 未绑定目录` };

  const sourcePath = path.join(sourceFolder, filename);
  if (!fs.existsSync(sourcePath)) return { success: false, error: `源目录中不存在: ${filename}` };

  const threshold = getPublishThresholdBytes();
  const stat = fs.statSync(sourcePath);
  if (stat.size >= threshold) {
    const mb = getSettings().file_size_threshold_mb ?? 100;
    return { success: false, error: `文件超过 ${mb}MB，多账号发布仅支持小文件快速上传` };
  }

  const targetFolder = getFolder(targetAccountCode);
  const targetPath = targetFolder ? path.join(targetFolder, filename) : null;
  const hasLocalCopy = !!(targetPath && fs.existsSync(targetPath));

  if (hasLocalCopy) {
    const status = getMaterialStatus(targetAccountCode, filename);
    if (status === "published") {
      return { success: false, error: `账号 ${targetAccountCode} 已发布过该素材` };
    }
    if (status === "reviewing") {
      return { success: false, error: `账号 ${targetAccountCode} 该素材正在审核中` };
    }
    if (status === "publishing") {
      return { success: false, error: `账号 ${targetAccountCode} 该素材正在发布中` };
    }
  }

  const filepath = hasLocalCopy ? targetPath! : sourcePath;
  return uploadPublishSmall(targetAccountCode, filename, opts, {
    filepath,
    skipPublishedCheck: !hasLocalCopy,
  });
}

export async function publishMultiAccount(
  sourceAccountCode: string,
  filename: string,
  targetAccountCodes: string[],
  opts: PublishOptions = {},
): Promise<Array<{ account: string; success: boolean; error?: string; data?: Record<string, unknown> }>> {
  const unique = [...new Set(targetAccountCodes)];
  const results: Array<{ account: string; success: boolean; error?: string; data?: Record<string, unknown> }> = [];
  for (const code of unique) {
    const r = await publishFileToAccount(code, sourceAccountCode, filename, opts);
    results.push({ account: code, ...r });
  }
  return results;
}

export async function publishAll(
  accountCode: string,
): Promise<Array<{ file: string; success: boolean; error?: string; data?: Record<string, unknown> }>> {
  const materials = listMaterials(accountCode);
  const results = [];
  for (const m of materials) {
    if (m.status !== "pending" && m.status !== "failed") continue;
    const r = await publishFile(accountCode, m.name);
    results.push({ file: m.name, ...r });
  }
  return results;
}

// ═══ 封面上传 ═══

export async function uploadCover(
  accountCode: string,
  coverPath: string,
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  try {
    const buf = fs.readFileSync(coverPath);
    const form = new FormData();
    form.append("file", new Blob([buf]), path.basename(coverPath));

    const resp = await fetch(COVER_UPLOAD_URL, {
      method: "POST",
      headers: authHeader(account.token),
      body: form,
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false, error: result.msg || "封面上传失败" };
    return { success: true, data: result.data };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

// ═══ 视频查询 ═══

export async function searchVideos(
  accountCode: string,
  page = 1,
  size = 20,
  status?: number | null,
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  const body: Record<string, unknown> = { pageNo: page, pageSize: size };
  if (status != null) body.status = status;

  try {
    const resp = await fetch(SEARCH_URL, {
      method: "POST",
      headers: { ...authHeader(account.token), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false, error: result.msg || "查询失败" };
    return { success: true, data: result.data };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

// ═══ 视频删除 ═══

export async function deleteVideo(
  accountCode: string,
  qipuId: number,
): Promise<{ success: boolean; error?: string }> {
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  try {
    const resp = await fetch(DELETE_URL, {
      method: "POST",
      headers: { ...authHeader(account.token), "Content-Type": "application/json" },
      body: JSON.stringify({ qipuId }),
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false, error: result.msg || "删除失败" };
    return { success: true };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

// ═══ 数据统计 ═══

export async function getUserData(
  accountCode: string,
  dateType = 7,
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  try {
    const resp = await fetch(DATA_USER_URL, {
      method: "POST",
      headers: { ...authHeader(account.token), "Content-Type": "application/json" },
      body: JSON.stringify({ dateType }),
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false, error: result.msg || "查询失败" };
    return { success: true, data: result.data };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

export async function getVideoData(
  accountCode: string,
  qipuId: number,
  dateType = 7,
): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
  const account = getAccount(accountCode);
  if (!account) return { success: false, error: `账号 ${accountCode} 未配置` };

  try {
    const resp = await fetch(DATA_VIDEO_URL, {
      method: "POST",
      headers: { ...authHeader(account.token), "Content-Type": "application/json" },
      body: JSON.stringify({ dateType, qipuId }),
    });
    const result = await resp.json();
    if (result.code !== 0) return { success: false, error: result.msg || "查询失败" };
    return { success: true, data: result.data };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}
