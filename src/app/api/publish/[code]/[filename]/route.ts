import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { publishFile, type PublishProgress } from "@/lib/publisher";
import { getAccountDir } from "@/lib/config";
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

  const form = await req.formData();
  const title = (form.get("title") as string | null)?.trim() || undefined;
  const desc = (form.get("desc") as string | null)?.trim() || "";
  const tags = (form.get("tags") as string | null)?.trim() || undefined;
  const categoryId = (form.get("categoryId") as string | null)?.trim() || undefined;
  const uploadStatement = form.get("uploadStatement") ? parseInt(form.get("uploadStatement") as string) : undefined;
  const stream = form.get("stream") === "1";

  let coverPath: string | undefined;
  const coverFile = form.get("cover") as File | null;
  if (coverFile && coverFile.size > 0) {
    const folder = getAccountDir(code) || os.tmpdir();
    coverPath = path.join(folder, `_cover_${Date.now()}_${coverFile.name}`);
    const buf = Buffer.from(await coverFile.arrayBuffer());
    fs.writeFileSync(coverPath, buf);
  }

  if (stream) {
    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        const send = (data: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };

        try {
          const result = await publishFile(code, decoded, {
            title, desc, coverPath, tags, categoryId, uploadStatement,
            onProgress: (p: PublishProgress) => send({ type: "progress", ...p }),
          });
          send({ type: "result", ...result });
        } catch (e) {
          send({ type: "error", error: String(e) });
        } finally {
          if (coverPath && fs.existsSync(coverPath)) fs.unlinkSync(coverPath);
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  try {
    const result = await publishFile(code, decoded, {
      title, desc, coverPath, tags, categoryId, uploadStatement,
    });
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result);
  } finally {
    if (coverPath && fs.existsSync(coverPath)) fs.unlinkSync(coverPath);
  }
}
