import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { SUPPORTED_EXTENSIONS, getAccountDir } from "@/lib/config";
import { validateAccountCode } from "@/lib/validate";
import { suppressWatcherFor } from "@/lib/watcher";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const folder = getAccountDir(code);
  if (!folder) {
    return NextResponse.json({ error: "该账号未绑定素材目录" }, { status: 400 });
  }
  if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });

  const formData = await req.formData();
  const files = formData.getAll("files") as File[];

  const saved: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const safeName = path.basename(file.name);
    const ext = path.extname(safeName).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      skipped.push(safeName);
      continue;
    }

    let dest = path.join(folder, safeName);
    if (fs.existsSync(dest)) {
      const parsed = path.parse(safeName);
      let i = 1;
      while (fs.existsSync(dest)) {
        dest = path.join(folder, `${parsed.name}_${i}${parsed.ext}`);
        i++;
      }
    }

    const destName = path.basename(dest);
    suppressWatcherFor(code, destName);
    const arrayBuffer = await file.arrayBuffer();
    fs.writeFileSync(dest, Buffer.from(arrayBuffer));
    saved.push(destName);
  }

  return NextResponse.json({ uploaded: saved, skipped, count: saved.length });
}
