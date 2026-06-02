import { NextRequest, NextResponse } from "next/server";
import { getUserData } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const days = parseInt(new URL(req.url).searchParams.get("days") || "7");
  const result = await getUserData(code, days);
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
