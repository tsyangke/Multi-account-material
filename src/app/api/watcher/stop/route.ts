import { NextResponse } from "next/server";
import { stopWatcher } from "@/lib/watcher";

export async function POST() {
  stopWatcher();
  return NextResponse.json({ watching: false, accounts: [] });
}
