"use client";

import { useStore } from "@/lib/store";

const TABS: Array<{ key: "mat" | "vid" | "sta" | "his"; label: string }> = [
  { key: "mat", label: "素材管理" },
  { key: "vid", label: "平台视频" },
  { key: "sta", label: "数据统计" },
  { key: "his", label: "发布记录" },
];

export default function Tabs() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);

  return (
    <div className="flex border-b border-bd mb-4">
      {TABS.map((t) => (
        <button
          key={t.key}
          onClick={() => setTab(t.key)}
          className={`px-4 py-2.5 text-[13px] font-medium cursor-pointer border-b-2 transition-all duration-150 bg-transparent border-x-0 border-t-0 -mb-[1px]
            ${tab === t.key ? "text-t0 border-b-t0" : "text-t2 border-b-transparent hover:text-t0 hover:border-b-bdh"}
          `}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
