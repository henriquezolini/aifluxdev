import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { OracleAttachment } from "@flux/core";

export const INSTRUCTIONS_PATH = fileURLToPath(
  new URL("../../oraculo/instrucoes.md", import.meta.url),
);

export type OracleFolder = { home: string; companyId: string; id: string };

export const conversationFolder = ({ home, companyId, id }: OracleFolder): string =>
  join(home, "oraculo", companyId, id);

export const attachmentPath = (folder: OracleFolder, name: string): string =>
  join(conversationFolder(folder), "anexos", name);

function writePrivate(path: string, content: string | Uint8Array): string {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, content, { mode: 0o600 });
  return path;
}

export const writeAttachment = (folder: OracleFolder, { name, data }: OracleAttachment): string =>
  writePrivate(attachmentPath(folder, name), data);

export const readAttachment = (folder: OracleFolder, name: string): Buffer =>
  readFileSync(attachmentPath(folder, name));

export const writeHistory = (folder: OracleFolder, text: string): string =>
  writePrivate(join(conversationFolder(folder), "historico.md"), text);

export const removeConversation = (folder: OracleFolder): void =>
  rmSync(conversationFolder(folder), { recursive: true, force: true });

export function companyFolders({ home, companyId, id }: OracleFolder): string[] {
  const folders = [conversationFolder({ home, companyId, id }), join(home, "arquivos", companyId)];
  for (const folder of folders) mkdirSync(folder, { recursive: true, mode: 0o700 });
  return folders;
}
