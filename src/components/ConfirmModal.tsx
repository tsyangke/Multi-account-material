"use client";

import { useState, useCallback, useRef, useEffect, createContext, useContext } from "react";
import Spinner from "./Spinner";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used within ConfirmProvider");
  return ctx.confirm;
}

interface InternalState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<InternalState | null>(null);
  const [busy, setBusy] = useState(false);
  const backdropRef = useRef<HTMLDivElement>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setState({ ...options, resolve });
    });
  }, []);

  const close = useCallback((result: boolean) => {
    if (!state) return;
    state.resolve(result);
    setState(null);
    setBusy(false);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [state, close]);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {state && (
        <div
          ref={backdropRef}
          className="fixed inset-0 z-[250] grid place-items-center bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => { if (e.target === e.currentTarget) close(false); }}
        >
          <div
            className="bg-c1 border border-bd rounded-[12px] w-[380px] max-w-[90vw] shadow-lg"
            style={{ animation: "modal-in .2s cubic-bezier(.16,1,.3,1)" }}
          >
            <div className="flex justify-between items-center px-4 py-3.5 border-b border-bd">
              <h3 className="text-[14px] font-semibold tracking-tight">{state.title}</h3>
              <button
                onClick={() => close(false)}
                className="w-7 h-7 grid place-items-center rounded-md text-t2 hover:bg-c2 hover:text-t0 transition-all duration-150 text-lg border-0 bg-transparent cursor-pointer"
              >
                &times;
              </button>
            </div>
            <div className="px-4 py-4">
              <p className="text-[13px] text-t1 leading-relaxed whitespace-pre-line">{state.message}</p>
            </div>
            <div className="px-4 py-3 border-t border-bd flex justify-end gap-2 bg-c0 rounded-b-[12px]">
              <button
                onClick={() => close(false)}
                className="px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-bd bg-c1 shadow-sm text-t0 cursor-pointer hover:bg-ch transition-all duration-150"
              >
                {state.cancelText || "取消"}
              </button>
              <button
                onClick={() => {
                  setBusy(true);
                  close(true);
                }}
                disabled={busy}
                className={`px-3.5 py-1.5 rounded-md text-[12px] font-medium border border-transparent shadow-sm cursor-pointer transition-all duration-150 disabled:opacity-30 flex items-center gap-1.5
                  ${state.danger
                    ? "bg-dg text-white hover:opacity-90"
                    : "bg-t0 text-c0 hover:opacity-90"
                  }
                `}
              >
                {busy ? <Spinner /> : null}
                {state.confirmText || "确认"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
