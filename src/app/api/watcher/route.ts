import { NextResponse } from "next/server";
import { getWatcherStatus } from "@/lib/watcher";

export async function GET() {
  const status = getWatcherStatus();
  return NextResponse.json({ watching: status.active, accounts: status.accounts });
}
