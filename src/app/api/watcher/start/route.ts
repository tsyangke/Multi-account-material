import { NextResponse } from "next/server";
import { startWatcher, getWatcherStatus } from "@/lib/watcher";

export async function POST() {
  startWatcher();
  const status = getWatcherStatus();
  return NextResponse.json({ watching: status.active, accounts: status.accounts });
}
