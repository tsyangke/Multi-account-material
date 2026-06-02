import { NextRequest, NextResponse } from "next/server";
import { validateAccountCode } from "@/lib/validate";
import { syncWithRemote } from "@/lib/state";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  try {
    const result = await syncWithRemote(code);
    return NextResponse.json({ success: true, ...result });
  } catch (e) {
    return NextResponse.json(
      { error: String(e) },
      { status: 500 },
    );
  }
}
