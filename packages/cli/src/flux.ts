import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type InputFileName, type InputFileOf, readInputFile } from "@flux/core";
import type { Input } from "./args.ts";
import { Client } from "./client.ts";
import type { Environment } from "./panel.ts";
import { accept, misuse } from "./stop.ts";

export class Flux {
  readonly api: Client;
  readonly env: Environment;
  readonly cwd: string;
  readonly command: string;

  constructor(env: Environment, cwd: string, command: string, company: string | undefined) {
    this.env = env;
    this.cwd = cwd;
    this.command = command;
    this.api = new Client(env, cwd, company);
  }

  readBytes(path: string): Buffer {
    try {
      return readFileSync(resolve(this.cwd, path));
    } catch {
      throw misuse(`Não foi possível ler o arquivo ${path}.`, this.command);
    }
  }

  readText(path: string): string {
    const bytes = this.readBytes(path);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw misuse(`${path} não é um texto em UTF-8.`, this.command);
    }
  }

  text(input: Input, name = "texto"): string {
    const path = input.find("arquivo");
    return path === undefined ? input.get(name) : this.readText(path);
  }

  inputFile<Name extends InputFileName>(
    name: Name,
    input: Input,
    option = "arquivo",
  ): InputFileOf<Name> {
    return accept(readInputFile(name, this.readText(input.get(option)), this.command));
  }
}
