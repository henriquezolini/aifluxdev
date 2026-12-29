import { isUtf8 } from "node:buffer";
import { type DocumentMeta, ok, opensInBrowser, type Result, refuse } from "@flux/core";

export function decodeHeader(name: string, value = ""): Result<string> {
  try {
    return ok(decodeURIComponent(value).trim());
  } catch {
    return refuse(
      "dados_invalidos",
      `O cabeçalho ${name} não está codificado.`,
      "envie o arquivo pela página do épico, na tela, ou com: flux doc anexar EP-n",
    );
  }
}

const TEXT_MIME = /^(?:text\/|application\/json$)/;

function encoded(name: string): string {
  return encodeURIComponent(Buffer.from(name).toString("utf8")).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function contentHeaders(
  { title, extension, mime }: Pick<DocumentMeta, "title" | "extension" | "mime">,
  content: Buffer,
): Record<string, string> {
  const name = title.toLowerCase().endsWith(`.${extension}`) ? title : `${title}.${extension}`;
  const plain = name.replace(/[^\w. ()-]/g, "_");
  const isInline = opensInBrowser(extension);
  const charset = isUtf8(content) ? "utf-8" : "windows-1252";
  return {
    "Content-Type": TEXT_MIME.test(mime) ? `${mime}; charset=${charset}` : mime,
    "Content-Disposition": `${isInline ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${encoded(name)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...(isInline ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
  };
}
