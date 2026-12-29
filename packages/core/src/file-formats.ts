import type { DocType } from "./model/document.ts";
import { ok, type Result, refuse } from "./result.ts";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

type Kind = "png" | "jpg" | "gif" | "webp" | "pdf" | "xlsx" | "svg" | "texto";
type FileFormat = {
  mime: string;
  kind: Kind;
  reference: boolean;
  inline: boolean;
};

const image = (kind: Kind): FileFormat => ({
  mime: `image/${kind === "jpg" ? "jpeg" : kind}`,
  kind,
  reference: true,
  inline: true,
});
const text = (mime: string, reference: boolean, inline = true): FileFormat => ({
  mime,
  kind: "texto",
  reference,
  inline,
});

const FILE_FORMATS: Readonly<Record<string, FileFormat>> = {
  png: image("png"),
  jpg: image("jpg"),
  webp: image("webp"),
  gif: image("gif"),
  pdf: { mime: "application/pdf", kind: "pdf", reference: true, inline: true },
  md: text("text/markdown", true),
  txt: text("text/plain", true),
  csv: text("text/csv", true),
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    kind: "xlsx",
    reference: true,
    inline: false,
  },
  json: text("application/json", true),
  sql: text("text/plain", true),
  svg: { mime: "image/svg+xml", kind: "svg", reference: true, inline: false },
  html: text("text/html", true, false),
  log: text("text/plain", false),
  diff: text("text/plain", false),
  yaml: text("text/plain", false),
};
const ALIASES = new Map([
  ["jpeg", "jpg"],
  ["htm", "html"],
  ["yml", "yaml"],
]);
const UNKNOWN_MIME = "application/octet-stream";

export const REFERENCE_EXTENSIONS: readonly string[] = Object.keys(FILE_FORMATS).filter(
  (extension) => FILE_FORMATS[extension]?.reference,
);

const formatOf = (extension: string): FileFormat | undefined =>
  Object.hasOwn(FILE_FORMATS, extension) ? FILE_FORMATS[extension] : undefined;

export function opensInBrowser(extension: string): boolean {
  return formatOf(extension)?.inline ?? false;
}

export type DocumentView = "markdown" | "imagem" | "pdf" | "texto" | "baixar";

export function viewOf(extension: string): DocumentView {
  const format = formatOf(extension);
  if (!format?.inline) return "baixar";
  if (extension === "md") return "markdown";
  if (format.mime.startsWith("image/")) return "imagem";
  return format.kind === "pdf" ? "pdf" : "texto";
}

function hasAt(data: Uint8Array, signature: string, offset = 0): boolean {
  if (data.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (data[offset + i] !== signature.charCodeAt(i)) return false;
  }
  return true;
}

function contains(data: Uint8Array, wanted: string): boolean {
  const first = wanted.charCodeAt(0);
  for (let at = data.indexOf(first); at !== -1; at = data.indexOf(first, at + 1)) {
    if (hasAt(data, wanted, at)) return true;
  }
  return false;
}

const BINARY_KINDS: Record<Exclude<Kind, "texto" | "svg">, (data: Uint8Array) => boolean> = {
  png: (data) => hasAt(data, "\x89PNG\r\n\x1a\n"),
  jpg: (data) => hasAt(data, "\xff\xd8\xff"),
  gif: (data) => hasAt(data, "GIF87a") || hasAt(data, "GIF89a"),
  webp: (data) => hasAt(data, "RIFF") && hasAt(data, "WEBP", 8),
  pdf: (data) => hasAt(data, "%PDF-"),
  xlsx: (data) => hasAt(data, "PK\x03\x04") && contains(data, "xl/workbook"),
};

const isControl = (byte: number) =>
  (byte < 0x20 && ![0x09, 0x0a, 0x0c, 0x0d, 0x1b].includes(byte)) || byte === 0x7f;

export function isPlainText(data: Uint8Array): boolean {
  return !data.some(isControl) && !Object.values(BINARY_KINDS).some((matches) => matches(data));
}

function matchesKind(kind: Kind, data: Uint8Array): boolean {
  if (kind === "texto") return isPlainText(data);
  if (kind === "svg") return isPlainText(data) && contains(data, "<svg");
  return BINARY_KINDS[kind](data);
}

export type FileKind = { extension: string; mime: string };

export function baseNameOf(name: string): string {
  const last = name.split(/[/\\]/).at(-1) ?? "";
  const clean = last.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "").trim();
  return /^\.*$/.test(clean) ? "" : clean;
}

export function requireSize(bytes: number, name = "O arquivo"): Result<true> {
  if (bytes <= MAX_FILE_BYTES) return ok(true);
  return refuse(
    "arquivo_grande",
    `${name} passa do limite de ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
    "reduza ou divida o arquivo e envie de novo na tela, ou com: flux doc anexar EP-n",
  );
}

export const extensionOf = (name: string): string => {
  const written = /\.([a-z0-9]{1,16})$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  return ALIASES.get(written) ?? written;
};

export function requireReferenceFormat(name: string): Result<true> {
  if (formatOf(extensionOf(name))?.reference) return ok(true);
  return refuse(
    "formato_nao_aceito",
    `${name} não pode ser referência. Formatos aceitos: ${REFERENCE_EXTENSIONS.join(", ")}.`,
    "converta o arquivo e envie na tela, ou guarde como anexo: flux doc anexar EP-n",
  );
}

export function identifyFile(type: DocType, name: string, data: Uint8Array): Result<FileKind> {
  if (data.length === 0) {
    return refuse(
      "arquivo_vazio",
      `O arquivo ${name} está vazio.`,
      "confira o arquivo e envie de novo na tela, ou com: flux doc anexar EP-n",
    );
  }
  if (type === "referencia") {
    const allowed = requireReferenceFormat(name);
    if (!allowed.ok) return allowed;
  }
  const extension = extensionOf(name);
  const format = formatOf(extension);
  if (!format) return ok({ extension: extension || "bin", mime: UNKNOWN_MIME });
  if (matchesKind(format.kind, data)) return ok({ extension, mime: format.mime });
  return refuse(
    "conteudo_diferente",
    `O conteúdo de ${name} não é de um arquivo .${extension}.`,
    "confira o arquivo (texto deve estar em UTF-8) e envie de novo na tela, ou com: flux doc anexar EP-n",
  );
}
