const SAFE_NAME = /^[a-zA-Z0-9_\-\u4e00-\u9fff@.]+$/;

export function validateFilename(name: string): string | null {
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\") || !SAFE_NAME.test(name)) {
    return "文件名不合法";
  }
  return null;
}

export function validateAccountCode(code: string): string | null {
  if (!code || code.includes("..") || code.includes("/") || code.includes("\\")) {
    return "账号代码不合法";
  }
  return null;
}
