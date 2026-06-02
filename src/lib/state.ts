import fs from "fs";
import path from "path";
import { STATE_DIR, SUPPORTED_EXTENSIONS, getAccountDir, getAccount } from "./config";

const STATE_FILE = path.join(STATE_DIR, "published.json");

/**
 * 素材在远端平台的发布状态
 * - pending: 本地待发布（未上传过）
 * - published: 远端已发布
 * - reviewing: 远端审核中
 * - publishing: 正在发布/处理中
 * - failed: 审核未通过
 */
export type MaterialStatus = "pending" | "published" | "reviewing" | "publishing" | "failed";

interface PublishRecord {
  published_at: string;
  result: Record<string, unknown> | null;
  /** 远端实际状态，旧记录可能没有此字段，默认视为 published */
  remote_status?: MaterialStatus;
}

function ensure() {
  if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) fs.writeFileSync(STATE_FILE, "{}", "utf-8");
}

export function loadState(): Record<string, PublishRecord> {
  ensure();
  try {
    const text = fs.readFileSync(STATE_FILE, "utf-8").trim();
    if (!text) return {};
    return JSON.parse(text);
  } catch {
    fs.writeFileSync(STATE_FILE, "{}", "utf-8");
    return {};
  }
}

function saveState(state: Record<string, PublishRecord>) {
  ensure();
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf-8");
  fs.renameSync(tmp, STATE_FILE);
}

export function isPublished(accountCode: string, filename: string): boolean {
  return `${accountCode}/${filename}` in loadState();
}

/**
 * 获取素材的完整状态。
 * 如果在 state 中存在记录，根据 remote_status 返回对应状态；
 * 旧记录没有 remote_status 字段的默认视为 published。
 */
export function getMaterialStatus(accountCode: string, filename: string): MaterialStatus {
  const state = loadState();
  const record = state[`${accountCode}/${filename}`];
  if (!record) return "pending";
  return record.remote_status || "published";
}

export function markPublished(
  accountCode: string,
  filename: string,
  result: Record<string, unknown> | null = null,
  remoteStatus: MaterialStatus = "published",
) {
  const state = loadState();
  state[`${accountCode}/${filename}`] = {
    published_at: new Date().toISOString(),
    result,
    remote_status: remoteStatus,
  };
  saveState(state);
}

export function unmarkPublished(accountCode: string, filename: string): boolean {
  const state = loadState();
  const key = `${accountCode}/${filename}`;
  if (key in state) {
    delete state[key];
    saveState(state);
    return true;
  }
  return false;
}

export function removeRecord(accountCode: string, filename: string) {
  unmarkPublished(accountCode, filename);
}

export function getRecordsForAccount(
  accountCode: string,
): Record<string, PublishRecord> {
  const state = loadState();
  const prefix = `${accountCode}/`;
  const result: Record<string, PublishRecord> = {};
  for (const [k, v] of Object.entries(state)) {
    if (k.startsWith(prefix)) {
      result[k.slice(prefix.length)] = v;
    }
  }
  return result;
}

/**
 * Purge published records for files that no longer exist in the account's
 * bound directory. This prevents stale "已发布" counts when files are removed
 * or the watch_dir is changed.
 */
export function purgeStaleRecords(accountCode: string): number {
  const folder = getAccountDir(accountCode);
  const state = loadState();
  const prefix = `${accountCode}/`;
  let purged = 0;

  const existingFiles = new Set<string>();
  if (folder && fs.existsSync(folder)) {
    for (const name of fs.readdirSync(folder)) {
      const ext = path.extname(name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        const fp = path.join(folder, name);
        try {
          if (fs.statSync(fp).isFile()) existingFiles.add(name);
        } catch { /* skip */ }
      }
    }
  }

  for (const key of Object.keys(state)) {
    if (!key.startsWith(prefix)) continue;
    const filename = key.slice(prefix.length);
    if (!existingFiles.has(filename)) {
      delete state[key];
      purged++;
    }
  }

  if (purged > 0) saveState(state);
  return purged;
}

/**
 * Clear all published records for an account (used when resetting state
 * or re-binding a directory).
 */
export function clearAccountRecords(accountCode: string): number {
  const state = loadState();
  const prefix = `${accountCode}/`;
  let cleared = 0;
  for (const key of Object.keys(state)) {
    if (key.startsWith(prefix)) {
      delete state[key];
      cleared++;
    }
  }
  if (cleared > 0) saveState(state);
  return cleared;
}

const SEARCH_URL = "https://mp-open.iqiyi.com/mp/creator-open/1.0/video/search";

/**
 * 将爱奇艺远端 status 映射为本地 MaterialStatus
 * 远端返回字符串: PUBLISHED / AUDITING / PUBLISH_FAIL / COVER_RELEASING
 * 兼容旧版数字: 1=已发布, 2=审核中, 3=审核失败
 */
function mapRemoteStatus(status: string | number): MaterialStatus {
  const s = String(status).toUpperCase();
  switch (s) {
    case "PUBLISHED":
    case "1":
      return "published";
    case "AUDITING":
    case "COVER_RELEASING":
    case "2":
    case "0":
      return "reviewing";
    case "PUBLISH_FAIL":
    case "3":
      return "failed";
    default:
      return "reviewing";
  }
}

/**
 * Sync local published state with the remote platform.
 * Fetches ALL videos (all statuses) from iQIYI and matches them against local
 * files by comparing the video title (stripped of prefix) with local filenames.
 * Correctly maps remote status (审核中/已发布/审核失败) to local state.
 */
export async function syncWithRemote(
  accountCode: string,
): Promise<{ synced: number; cleared: number; remoteCount: number }> {
  const account = getAccount(accountCode);
  if (!account) throw new Error(`账号 ${accountCode} 未配置`);

  const folder = getAccountDir(accountCode);
  const localFiles = new Set<string>();
  if (folder && fs.existsSync(folder)) {
    for (const name of fs.readdirSync(folder)) {
      const ext = path.extname(name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        try {
          if (fs.statSync(path.join(folder, name)).isFile()) {
            localFiles.add(name);
          }
        } catch { /* skip */ }
      }
    }
  }

  const remoteVideos: Array<{ displayName: string; qipuId: number; createTime: string; status: string | number }> = [];
  let page = 1;
  const pageSize = 30;

  while (true) {
    const resp = await fetch(SEARCH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pageNo: page, pageSize }),
    });
    const result = await resp.json();
    if (result.code !== 0) {
      throw new Error(result.msg || "获取远端视频列表失败");
    }

    const items = result.data?.result || [];
    remoteVideos.push(...items);

    if (items.length < pageSize) break;
    page++;
    if (page > 50) break;
  }

  const prefix = account.default_title_prefix || "";

  const remoteMatchMap = new Map<string, MaterialStatus>();
  for (const v of remoteVideos) {
    let title = v.displayName || "";
    if (prefix && title.startsWith(prefix)) {
      title = title.slice(prefix.length);
    }

    const status = mapRemoteStatus(v.status);

    for (const localName of localFiles) {
      const baseName = path.parse(localName).name;
      if (title === baseName || title === localName) {
        const existing = remoteMatchMap.get(localName);
        if (!existing || statusPriority(status) > statusPriority(existing)) {
          remoteMatchMap.set(localName, status);
        }
      }
    }
  }

  const state = loadState();
  const statePrefix = `${accountCode}/`;
  let cleared = 0;
  const RECENT_THRESHOLD_MS = 5 * 60 * 1000;
  const now = Date.now();

  for (const key of Object.keys(state)) {
    if (!key.startsWith(statePrefix)) continue;
    const filename = key.slice(statePrefix.length);
    if (remoteMatchMap.has(filename)) continue;
    const record = state[key];
    const publishedAt = record.published_at ? new Date(record.published_at).getTime() : 0;
    const isRecent = now - publishedAt < RECENT_THRESHOLD_MS;
    if (isRecent && record.remote_status === "publishing") continue;
    delete state[key];
    cleared++;
  }

  let synced = 0;
  for (const [filename, status] of remoteMatchMap) {
    state[`${accountCode}/${filename}`] = {
      published_at: new Date().toISOString(),
      result: { synced_from_remote: true },
      remote_status: status,
    };
    synced++;
  }

  saveState(state);

  return {
    synced,
    cleared,
    remoteCount: remoteVideos.length,
  };
}

/**
 * 状态优先级：当同一文件匹配到多个远端视频时，取优先级最高的状态。
 * published > reviewing > publishing > failed
 */
function statusPriority(s: MaterialStatus): number {
  switch (s) {
    case "published": return 4;
    case "reviewing": return 3;
    case "publishing": return 2;
    case "failed": return 1;
    default: return 0;
  }
}
