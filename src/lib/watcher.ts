import fs from "fs";
import path from "path";
import { watch, FSWatcher } from "chokidar";
import { SUPPORTED_EXTENSIONS, loadConfig, getAccount } from "./config";
import { publishFile } from "./publisher";
import { getMaterialStatus } from "./state";

const watchers: Map<string, FSWatcher> = new Map();

/**
 * 内部写入抑制集合。
 * 软件自身上传/复制文件到 watch_dir 前注册到此集合，
 * watcher 检测到新文件时跳过已抑制的条目，避免重复发布。
 */
const suppressedFiles: Map<string, number> = new Map();
const SUPPRESS_TTL_MS = 120_000;

export function suppressWatcherFor(accountCode: string, filename: string) {
  suppressedFiles.set(`${accountCode}/${filename}`, Date.now());
}

function isSuppressed(accountCode: string, filename: string): boolean {
  const key = `${accountCode}/${filename}`;
  const ts = suppressedFiles.get(key);
  if (!ts) return false;
  if (Date.now() - ts > SUPPRESS_TTL_MS) {
    suppressedFiles.delete(key);
    return false;
  }
  return true;
}

function consumeSuppression(accountCode: string, filename: string) {
  suppressedFiles.delete(`${accountCode}/${filename}`);
}

async function waitStableThenPublish(accountCode: string, filepath: string) {
  const filename = path.basename(filepath);

  if (!getAccount(accountCode)) return;
  if (isSuppressed(accountCode, filename)) {
    consumeSuppression(accountCode, filename);
    return;
  }

  let prevSize = -1;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    if (isSuppressed(accountCode, filename)) {
      consumeSuppression(accountCode, filename);
      return;
    }
    try {
      const stat = fs.statSync(filepath);
      if (stat.size === prevSize && stat.size > 0) break;
      prevSize = stat.size;
    } catch {
      return;
    }
    if (i === 29) return;
  }

  const status = getMaterialStatus(accountCode, filename);
  if (status !== "pending") return;

  try {
    await publishFile(accountCode, filename);
  } catch (e) {
    console.error(`[watcher] 自动发布失败: ${accountCode}/${filename}`, e);
  }
}

function startAccountWatcher(code: string, dir: string) {
  if (watchers.has(code)) return;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const w = watch(dir, {
    ignoreInitial: true,
    depth: 0,
    ignored: /(^|[\/\\])[\._]/,
  });

  w.on("add", (filepath) => {
    const ext = path.extname(filepath).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) return;
    waitStableThenPublish(code, filepath);
  });

  watchers.set(code, w);
  console.log(`[watcher] 账号 ${code} 监听已启动: ${dir}`);
}

function stopAccountWatcher(code: string) {
  const w = watchers.get(code);
  if (w) {
    w.close();
    watchers.delete(code);
    console.log(`[watcher] 账号 ${code} 监听已停止`);
  }
}

export function startWatcher() {
  const cfg = loadConfig();
  for (const [code, account] of Object.entries(cfg.accounts)) {
    if (account.watch_dir) {
      startAccountWatcher(code, account.watch_dir);
    }
  }
}

export function stopWatcher() {
  for (const [code] of watchers) {
    stopAccountWatcher(code);
  }
}

export function refreshWatchers() {
  const cfg = loadConfig();
  const activeCodes = new Set(Object.keys(cfg.accounts));

  for (const [code] of watchers) {
    if (!activeCodes.has(code)) {
      stopAccountWatcher(code);
    }
  }

  for (const [code, account] of Object.entries(cfg.accounts)) {
    if (account.watch_dir) {
      if (!watchers.has(code)) {
        startAccountWatcher(code, account.watch_dir);
      }
    }
  }
}

export function isWatching(): boolean {
  return watchers.size > 0;
}

export function getWatcherStatus(): { active: boolean; accounts: string[] } {
  return {
    active: watchers.size > 0,
    accounts: Array.from(watchers.keys()),
  };
}
