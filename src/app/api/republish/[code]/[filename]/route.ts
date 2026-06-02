import { NextRequest, NextResponse } from "next/server";
import { unmarkPublished } from "@/lib/state";
import { validateAccountCode, validateFilename } from "@/lib/validate";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string; filename: string }> },
) {
  const { code, filename } = await params;
  const decoded = decodeURIComponent(filename);

  let err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  err = validateFilename(decoded);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const wasPublished = unmarkPublished(code, decoded);
  return NextResponse.json({ success: true, was_published: wasPublished });
}
