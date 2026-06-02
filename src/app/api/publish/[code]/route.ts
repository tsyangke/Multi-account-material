import { NextRequest, NextResponse } from "next/server";
import { publishAll } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const results = await publishAll(code);
  return NextResponse.json({ results });
}
