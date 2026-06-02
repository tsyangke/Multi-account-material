import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getAccountDir } from "@/lib/config";
import { removeRecord } from "@/lib/state";
import { validateAccountCode, validateFilename } from "@/lib/validate";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string; filename: string }> },
) {
  const { code, filename } = await params;
  const decoded = decodeURIComponent(filename);

  let err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  err = validateFilename(decoded);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const folder = getAccountDir(code);
  if (!folder) {
    return NextResponse.json({ error: "该账号未绑定素材目录" }, { status: 400 });
  }

  const filepath = path.join(folder, decoded);
  if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
  removeRecord(code, decoded);

  return NextResponse.json({ success: true });
}
