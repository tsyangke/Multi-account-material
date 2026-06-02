import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { getAccountDir } from "@/lib/config";
import { uploadCover } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const formData = await req.formData();
  const file = formData.get("file") as File;
  if (!file) return NextResponse.json({ error: "未选择文件" }, { status: 400 });

  const folder = getAccountDir(code) || os.tmpdir();
  const tmpPath = path.join(folder, `_cover_${file.name}`);
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(tmpPath, buf);
    const result = await uploadCover(code, tmpPath);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result);
  } finally {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  }
}
