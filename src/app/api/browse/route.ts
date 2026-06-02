import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parentPath = body.path;
    const folderName = body.name?.trim();

    if (!parentPath || !folderName) {
      return NextResponse.json({ error: "缺少路径或文件夹名" }, { status: 400 });
    }
    if (folderName.includes("/") || folderName.includes("\\") || folderName.includes("..") || folderName.startsWith(".")) {
      return NextResponse.json({ error: "文件夹名称不合法" }, { status: 400 });
    }

    const resolved = path.resolve(parentPath);
    const newPath = path.join(resolved, folderName);

    if (!newPath.startsWith(resolved)) {
      return NextResponse.json({ error: "路径不合法" }, { status: 400 });
    }
    if (fs.existsSync(newPath)) {
      return NextResponse.json({ error: "文件夹已存在" }, { status: 400 });
    }

    fs.mkdirSync(newPath, { recursive: true });
    return NextResponse.json({ success: true, path: newPath });
  } catch (e) {
    return NextResponse.json({ error: `创建失败: ${e}` }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const dirPath = req.nextUrl.searchParams.get("path") || os.homedir();
  const resolved = path.resolve(dirPath);

  if (!fs.existsSync(resolved)) {
    return NextResponse.json({ error: "路径不存在" }, { status: 404 });
  }

  try {
    const stat = fs.statSync(resolved);
    if (!stat.isDirectory()) {
      return NextResponse.json({ error: "不是目录" }, { status: 400 });
    }

    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    const dirs = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => ({
        name: e.name,
        path: path.join(resolved, e.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const parent = path.dirname(resolved);

    return NextResponse.json({
      current: resolved,
      parent: parent !== resolved ? parent : null,
      dirs,
    });
  } catch {
    return NextResponse.json({ error: "无法读取目录" }, { status: 403 });
  }
}
