"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  applyTheme,
  readStoredTheme,
  type Theme,
} from "@/lib/theme";

const THEMES: { key: Theme; label: string }[] = [
  { key: "light", label: "浅色" },
  { key: "dark", label: "深色" },
  { key: "system", label: "跟随系统" },
];

function ThemeIcon({
  type,
  className,
}: {
  type: Theme;
  className?: string;
}) {
  if (type === "light")
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="5" />
        <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
      </svg>
    );
  if (type === "dark")
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stored = readStoredTheme();
    setTheme(stored);
    applyTheme(stored);

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => {
      if (readStoredTheme() === "system") applyTheme("system");
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const select = useCallback((t: Theme) => {
    setTheme(t);
    localStorage.setItem("theme", t);
    applyTheme(t);
    setOpen(false);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="w-8 h-8 grid place-items-center rounded-md text-t2 hover:bg-c2 hover:text-t0 transition-all duration-150 cursor-pointer border-0 bg-transparent"
        title="主题设置"
      >
        <ThemeIcon type={theme} className="w-4 h-4" />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-1 bg-c1 border border-bd rounded-lg shadow-lg overflow-hidden w-36 z-50"
          style={{ animation: "modal-in .15s cubic-bezier(.16,1,.3,1)" }}
        >
          {THEMES.map((item) => (
            <button
              key={item.key}
              onClick={() => select(item.key)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-[12px] cursor-pointer transition-colors duration-100 border-0 bg-transparent text-left
                ${
                  theme === item.key
                    ? "text-ac bg-ac1 font-medium"
                    : "text-t1 hover:bg-c2 hover:text-t0"
                }
              `}
            >
              <ThemeIcon type={item.key} className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
