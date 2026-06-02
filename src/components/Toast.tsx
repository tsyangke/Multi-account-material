"use client";

import { useEffect, useState, useCallback } from "react";

interface ToastItem {
  id: number;
  message: string;
  ok: boolean;
}

let _push: ((msg: string, ok: boolean) => void) | null = null;

export function toast(message: string, ok = true) {
  _push?.(message, ok);
}

let nextId = 0;

export default function ToastContainer() {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((message: string, ok: boolean) => {
    const id = ++nextId;
    setItems((prev) => [...prev, { id, message, ok }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  useEffect(() => {
    _push = push;
    return () => { _push = null; };
  }, [push]);

  return (
    <div className="fixed top-[72px] right-[max(20px,calc((100vw-1120px)/2+20px))] z-[200] flex flex-col gap-1.5 pointer-events-none">
      {items.map((t) => (
        <div
          key={t.id}
          className={`px-3.5 py-2 rounded-md text-xs font-medium pointer-events-auto border shadow-sm max-w-72
            ${t.ok ? "border-ac2 bg-c1 text-t0" : "border-dg bg-c1 text-dg"}
          `}
          style={{ animation: "toast-in .25s cubic-bezier(.16,1,.3,1)" }}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
