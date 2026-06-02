"use client";

import { create } from "zustand";
import { api } from "./api";

export interface DirStatus {
  exists: boolean;
  readable: boolean;
  fileCount: number;
}

export interface AccountSummary {
  code: string;
  name: string;
  watch_dir: string;
  dir_status: DirStatus | null;
  total_files: number;
  published_count: number;
  unpublished_count: number;
}

export interface MaterialItem {
  name: string;
  size: number;
  size_mb: number;
  published: boolean;
  /** 素材的详细发布状态 */
  status: "pending" | "published" | "reviewing" | "publishing" | "failed";
}

interface AppStore {
  accounts: AccountSummary[];
  current: string | null;
  tab: "mat" | "vid" | "sta" | "his";
  /** 切换 Tab 或账号时递增，驱动各页重新拉取数据 */
  refreshEpoch: number;
  materials: MaterialItem[];
  watching: boolean;
  watchingAccounts: string[];
  loading: boolean;

  setTab: (t: AppStore["tab"]) => void;
  setCurrent: (code: string) => void;
  fetchAccounts: () => Promise<void>;
  fetchMaterials: () => Promise<void>;
  fetchWatcher: () => Promise<void>;
}

export const useStore = create<AppStore>((set, get) => ({
  accounts: [],
  current: null,
  tab: "mat",
  refreshEpoch: 0,
  materials: [],
  watching: false,
  watchingAccounts: [],
  loading: false,

  setTab: (t) => {
    set({ tab: t, refreshEpoch: get().refreshEpoch + 1 });
  },

  setCurrent: (code) => {
    set({ current: code });
    get().fetchMaterials();
  },

  fetchAccounts: async () => {
    const d = await api<{ accounts: AccountSummary[] }>("/api/accounts");
    const cur = get().current;
    set({ accounts: d.accounts });
    if (d.accounts.length && (!cur || !d.accounts.find((a) => a.code === cur))) {
      get().setCurrent(d.accounts[0].code);
    }
  },

  fetchMaterials: async () => {
    const code = get().current;
    if (!code) return;
    set({ loading: true });
    const d = await api<{ materials: MaterialItem[] }>(`/api/materials/${code}`);
    const mats = d.materials;

    const published = mats.filter((m) => m.published).length;
    const unpublished = mats.filter((m) => !m.published).length;

    set((s) => ({
      materials: mats,
      loading: false,
      accounts: s.accounts.map((a) =>
        a.code === code
          ? {
              ...a,
              total_files: mats.length,
              published_count: published,
              unpublished_count: unpublished,
            }
          : a,
      ),
    }));
  },

  fetchWatcher: async () => {
    const d = await api<{ watching: boolean; accounts: string[] }>("/api/watcher");
    set({ watching: d.watching, watchingAccounts: d.accounts || [] });
  },
}));
