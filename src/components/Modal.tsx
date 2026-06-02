"use client";

import { ReactNode, useEffect } from "react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}

export default function Modal({ open, onClose, title, children, footer, maxWidth = "420px" }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-200 grid place-items-center bg-black/40 backdrop-blur-[2px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="bg-c1 border border-bd rounded-[12px] max-w-[92vw] shadow-lg"
        style={{ width: maxWidth, animation: "modal-in .2s cubic-bezier(.16,1,.3,1)" }}
      >
        <div className="flex justify-between items-center px-4 py-3.5 border-b border-bd">
          <h3 className="text-[14px] font-semibold tracking-tight">{title}</h3>
          <button
            onClick={onClose}
            className="w-7 h-7 grid place-items-center rounded-md text-t2 hover:bg-c2 hover:text-t0 transition-all duration-150 text-lg border-0 bg-transparent cursor-pointer"
          >
            &times;
          </button>
        </div>
        <div className="p-4">{children}</div>
        {footer && (
          <div className="px-4 py-3 border-t border-bd flex justify-end gap-2 bg-c0 rounded-b-[12px]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
