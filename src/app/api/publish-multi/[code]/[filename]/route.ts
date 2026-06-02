import { NextRequest, NextResponse } from "next/server";
import { publishMultiAccount } from "@/lib/publisher";
import { validateAccountCode, validateFilename } from "@/lib/validate";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string; filename: string }> },
) {
  const { code, filename } = await params;
  const decoded = decodeURIComponent(filename);

  let err = validateAccountCode(code);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  err = validateFilename(decoded);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const accounts = body.accounts as string[] | undefined;
  if (!accounts?.length) {
    return NextResponse.json({ error: "请选择至少一个目标账号" }, { status: 400 });
  }
  for (const acct of accounts) {
    const acctErr = validateAccountCode(acct);
    if (acctErr) return NextResponse.json({ error: acctErr }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() || undefined : undefined;
  const desc = typeof body.desc === "string" ? body.desc.trim() : "";
  const tags = typeof body.tags === "string" ? body.tags.trim() || undefined : undefined;
  const uploadStatement = body.uploadStatement != null ? Number(body.uploadStatement) : undefined;

  const results = await publishMultiAccount(code, decoded, accounts, {
    title,
    desc,
    tags,
    uploadStatement,
  });

  const ok = results.filter((r) => r.success).length;
  const fail = results.length - ok;

  return NextResponse.json({
    results,
    summary: { total: results.length, ok, fail },
  });
}
