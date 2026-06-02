import { NextRequest, NextResponse } from "next/server";
import { deleteVideo } from "@/lib/publisher";
import { validateAccountCode } from "@/lib/validate";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string; qipuId: string }> },
) {
  const { code, qipuId } = await params;
  const err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const result = await deleteVideo(code, parseInt(qipuId));
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
