"use client";

import { useStore } from "@/lib/store";

export default function AccountBar({ onEdit }: { onEdit: (code: string) => void }) {
  const accounts = useStore((s) => s.accounts);
  const current = useStore((s) => s.current);
  const setCurrent = useStore((s) => s.setCurrent);
  const watchingAccounts = useStore((s) => s.watchingAccounts);

  return (
    <div className="flex gap-1.5 mb-3.5 flex-wrap items-center">
      {accounts.map((a) => {
        const isWatching = watchingAccounts.includes(a.code);
        const dirOk = a.dir_status?.exists && a.dir_status?.readable;
        return (
          <button
            key={a.code}
            onClick={() => setCurrent(a.code)}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium border cursor-pointer transition-all duration-150 group
              ${a.code === current ? "border-ac2 text-ac bg-ac1 shadow-sm" : "border-bd text-t1 bg-c1 hover:border-bdh hover:text-t0 hover:bg-c2 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"}
            `}
          >
            {isWatching && (
              <span
                className="w-[6px] h-[6px] rounded-full bg-green-500 flex-shrink-0"
                style={{ animation: "blink 2s infinite" }}
                title="监听中"
              />
            )}
            {!dirOk && a.watch_dir && (
              <span className="w-[6px] h-[6px] rounded-full bg-red-400 flex-shrink-0" title="目录异常" />
            )}
            {a.name}
            <span className="text-[10px] opacity-50 tabular-nums">
              {a.unpublished_count}/{a.total_files}
            </span>
            <svg
              onClick={(e) => { e.stopPropagation(); onEdit(a.code); }}
              className="w-3 h-3 opacity-0 group-hover:opacity-60 hover:!opacity-100 transition-opacity duration-150 cursor-pointer flex-shrink-0"
              viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
            >
              <path d="M11.5 2.5l2 2M2 14l1-4L11.5 1.5l2 2L5 12z" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
