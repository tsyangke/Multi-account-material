import fs from "fs";
import path from "path";
import yaml from "js-yaml";

const DATA_DIR = process.env.IQ_PUBLISHER_DATA_DIR
  || path.resolve(/* turbopackIgnore: true */ process.cwd());
export const BASE_DIR = DATA_DIR;
export const CONFIG_PATH = path.join(DATA_DIR, "config", "accounts.yaml");
export const STATE_DIR = path.join(DATA_DIR, "state");

export const SUPPORTED_EXTENSIONS = new Set([
  ".mp4", ".mov", ".avi", ".mkv", ".flv", ".wmv",
]);

export interface AccountConfig {
  name: string;
  token: string;
  watch_dir: string;
  default_category?: string;
  default_tags?: string[];
  default_title_prefix?: string;
}

export interface AppConfig {
  accounts: Record<string, AccountConfig>;
  settings: {
    file_size_threshold_mb: number;
    retry_count: number;
    watch_enabled: boolean;
    watch_interval_sec: number;
    supported_extensions: string[];
    chunk_size_mb: number;
    upload_concurrency: number;
  };
}

const DEFAULT_SETTINGS: AppConfig["settings"] = {
  file_size_threshold_mb: 100,
  retry_count: 3,
  watch_enabled: false,
  watch_interval_sec: 5,
  supported_extensions: [".mp4", ".mov", ".avi", ".mkv", ".flv", ".wmv"],
  chunk_size_mb: 4,
  upload_concurrency: 3,
};

export function loadConfig(): AppConfig {
  const dir = path.dirname(CONFIG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(CONFIG_PATH)) {
    const initial: AppConfig = { accounts: {}, settings: DEFAULT_SETTINGS };
    fs.writeFileSync(CONFIG_PATH, yaml.dump(initial, { lineWidth: -1 }), "utf-8");
    return initial;
  }
  const raw = yaml.load(fs.readFileSync(CONFIG_PATH, "utf-8")) as Partial<AppConfig>;
  return {
    accounts: raw?.accounts ?? {},
    settings: { ...DEFAULT_SETTINGS, ...raw?.settings },
  };
}

export function saveConfig(cfg: AppConfig) {
  const dir = path.dirname(CONFIG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = CONFIG_PATH + ".tmp";
  fs.writeFileSync(tmp, yaml.dump(cfg, { lineWidth: -1 }), "utf-8");
  fs.renameSync(tmp, CONFIG_PATH);
}

export function getAccount(code: string): AccountConfig | null {
  const cfg = loadConfig();
  return cfg.accounts[code] ?? null;
}

export function getAccountDir(code: string): string | null {
  const account = getAccount(code);
  if (!account || !account.watch_dir) return null;
  if (!fs.existsSync(account.watch_dir)) {
    fs.mkdirSync(account.watch_dir, { recursive: true });
  }
  return account.watch_dir;
}

export function getSettings(): AppConfig["settings"] {
  return loadConfig().settings;
}

export function getDirStatus(dirPath: string): { exists: boolean; readable: boolean; fileCount: number } {
  try {
    if (!fs.existsSync(dirPath)) return { exists: false, readable: false, fileCount: 0 };
    fs.accessSync(dirPath, fs.constants.R_OK);
    const entries = fs.readdirSync(dirPath);
    const settings = getSettings();
    const exts = new Set(settings.supported_extensions);
    const videoCount = entries.filter((e) => exts.has(path.extname(e).toLowerCase())).length;
    return { exists: true, readable: true, fileCount: videoCount };
  } catch {
    return { exists: true, readable: false, fileCount: 0 };
  }
}
