import { NextRequest, NextResponse } from "next/server";
import { searchVideos } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const url = new URL(req.url);
  const page = parseInt(url.searchParams.get("page") || "1");
  const size = Math.min(Math.max(parseInt(url.searchParams.get("size") || "20"), 1), 30);
  const statusStr = url.searchParams.get("status");
  const status = statusStr ? parseInt(statusStr) : undefined;

  const result = await searchVideos(code, page, size, status);
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
