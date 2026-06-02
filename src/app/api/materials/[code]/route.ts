import { NextRequest, NextResponse } from "next/server";
import { listMaterials } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ materials: listMaterials(code) });
}
