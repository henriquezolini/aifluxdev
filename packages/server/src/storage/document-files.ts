import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type DocType, type DocumentMeta, documentPlace } from "@flux/core";

const TEMPLATES_DIR = fileURLToPath(new URL("../../modelos", import.meta.url));

type Located = Pick<DocumentMeta, "id" | "companyId" | "epicKey" | "releaseKey" | "extension">;

export function documentPath(home: string, document: Located, version: number): string {
  const { id, companyId, extension } = document;
  return join(home, "arquivos", companyId, documentPlace(document), id, `v${version}.${extension}`);
}

export function writeDocument(
  home: string,
  document: Located,
  version: number,
  content: string | Uint8Array,
): void {
  const path = documentPath(home, document, version);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(`${path}.tmp`, content, { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

export function readDocument(home: string, document: Located, version: number): Buffer {
  return readFileSync(documentPath(home, document, version));
}

export function readTemplate(type: DocType): string {
  return readFileSync(join(TEMPLATES_DIR, `${type}.md`), "utf8");
}
