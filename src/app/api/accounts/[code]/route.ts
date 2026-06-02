import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { loadConfig, saveConfig, getDirStatus } from "@/lib/config";
import { validateAccountCode } from "@/lib/validate";
import { refreshWatchers } from "@/lib/watcher";
import { clearAccountRecords } from "@/lib/state";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const cfg = loadConfig();
  const account = cfg.accounts[code];
  if (!account) return NextResponse.json({ error: "账号不存在" }, { status: 404 });

  const raw = account.token || "";
  const masked = raw.length > 10 ? raw.slice(0, 6) + "****" + raw.slice(-4) : "****";
  const dirStatus = account.watch_dir ? getDirStatus(account.watch_dir) : null;

  return NextResponse.json({
    code,
    name: account.name || code,
    token: raw,
    token_masked: masked,
    watch_dir: account.watch_dir || "",
    dir_status: dirStatus,
    default_category: account.default_category || "",
    default_tags: account.default_tags || [],
    default_title_prefix: account.default_title_prefix || "",
  });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const cfg = loadConfig();
  if (!cfg.accounts[code]) {
    return NextResponse.json({ error: "账号不存在" }, { status: 404 });
  }

  const form = await req.formData();
  const account = cfg.accounts[code];

  const name = form.get("name") as string | null;
  const token = form.get("token") as string | null;
  const watchDir = form.get("watch_dir") as string | null;
  const category = form.get("category") as string | null;
  const tags = form.get("tags") as string | null;
  const titlePrefix = form.get("title_prefix") as string | null;

  if (name != null) account.name = name;
  if (token != null && token.trim()) account.token = token;
  if (watchDir != null && watchDir.trim()) {
    const newDir = watchDir.trim();
    if (!fs.existsSync(newDir)) {
      try {
        fs.mkdirSync(newDir, { recursive: true });
      } catch (e) {
        return NextResponse.json({ error: `无法创建目录: ${e}` }, { status: 400 });
      }
    }
    if (account.watch_dir !== newDir) {
      clearAccountRecords(code);
    }
    account.watch_dir = newDir;
  }
  if (category != null) account.default_category = category;
  if (tags != null) account.default_tags = tags.split(",").map((t) => t.trim()).filter(Boolean);
  if (titlePrefix != null) account.default_title_prefix = titlePrefix;

  saveConfig(cfg);
  refreshWatchers();
  return NextResponse.json({ success: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const cfg = loadConfig();
  if (!cfg.accounts[code]) {
    return NextResponse.json({ error: "账号不存在" }, { status: 404 });
  }
  delete cfg.accounts[code];
  saveConfig(cfg);
  clearAccountRecords(code);
  refreshWatchers();
  return NextResponse.json({ success: true });
}
