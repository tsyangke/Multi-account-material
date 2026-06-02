import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { loadConfig, saveConfig, getDirStatus } from "@/lib/config";
import { listMaterials } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";
import { refreshWatchers } from "@/lib/watcher";

export async function GET() {
  const cfg = loadConfig();
  const result = Object.entries(cfg.accounts).map(([code, info]) => {
    const materials = listMaterials(code);
    const dirStatus = info.watch_dir ? getDirStatus(info.watch_dir) : null;
    return {
      code,
      name: info.name || code,
      watch_dir: info.watch_dir || "",
      dir_status: dirStatus,
      total_files: materials.length,
      published_count: materials.filter((m) => m.published).length,
      unpublished_count: materials.filter((m) => !m.published).length,
    };
  });
  return NextResponse.json({ accounts: result });
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const code = (form.get("code") as string)?.trim();
  const name = (form.get("name") as string)?.trim();
  const token = (form.get("token") as string)?.trim();
  const watchDir = (form.get("watch_dir") as string)?.trim();
  const category = (form.get("category") as string)?.trim() ?? "";
  const tags = (form.get("tags") as string)?.trim() ?? "";

  if (!code || !name || !token) {
    return NextResponse.json({ error: "缺少必填字段" }, { status: 400 });
  }
  if (!watchDir) {
    return NextResponse.json({ error: "请指定素材目录路径" }, { status: 400 });
  }
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  if (!fs.existsSync(watchDir)) {
    try {
      fs.mkdirSync(watchDir, { recursive: true });
    } catch (e) {
      return NextResponse.json({ error: `无法创建目录: ${e}` }, { status: 400 });
    }
  }

  const cfg = loadConfig();
  if (cfg.accounts[code]) {
    return NextResponse.json({ error: `账号 ${code} 已存在` }, { status: 400 });
  }

  cfg.accounts[code] = {
    name,
    token,
    watch_dir: watchDir,
    default_category: category,
    default_tags: tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
  };
  saveConfig(cfg);
  refreshWatchers();

  return NextResponse.json({ success: true });
}
