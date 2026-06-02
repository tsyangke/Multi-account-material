"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import Header from "@/components/Header";
import AccountBar from "@/components/AccountBar";
import Tabs from "@/components/Tabs";
import MaterialsPage from "@/components/MaterialsPage";
import VideosPage from "@/components/VideosPage";
import StatsPage from "@/components/StatsPage";
import HistoryPage from "@/components/HistoryPage";
import { AddAccountModal, EditAccountModal } from "@/components/AccountModals";
import ToastContainer from "@/components/Toast";
import { ConfirmProvider } from "@/components/ConfirmModal";

export default function Home() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const fetchAccounts = useStore((s) => s.fetchAccounts);
  const fetchWatcher = useStore((s) => s.fetchWatcher);

  const [addOpen, setAddOpen] = useState(false);
  const [editCode, setEditCode] = useState<string | null>(null);

  useEffect(() => {
    fetchAccounts();
    fetchWatcher();
  }, [fetchAccounts, fetchWatcher]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "1") setTab("mat");
      if (e.key === "2") setTab("vid");
      if (e.key === "3") setTab("sta");
      if (e.key === "4") setTab("his");
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setTab]);

  return (
    <ConfirmProvider>
      <Header onAddAccount={() => setAddOpen(true)} />
      <div className="max-w-[1120px] mx-auto px-5 py-4">
        <AccountBar onEdit={(code) => setEditCode(code)} />
        <Tabs />
        {tab === "mat" && <MaterialsPage />}
        {tab === "vid" && <VideosPage />}
        {tab === "sta" && <StatsPage />}
        {tab === "his" && <HistoryPage />}
      </div>
      <AddAccountModal open={addOpen} onClose={() => setAddOpen(false)} />
      <EditAccountModal open={!!editCode} onClose={() => setEditCode(null)} editCode={editCode} />
      <ToastContainer />
    </ConfirmProvider>
  );
}
