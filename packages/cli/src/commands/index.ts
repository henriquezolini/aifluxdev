import type { Command } from "../args.ts";
import { hookCommand } from "../hooks/index.ts";
import { documentCommands } from "./documents.ts";
import { pluginCommands } from "./plugin.ts";
import { publishCommands } from "./publish.ts";
import { readCommands } from "./read.ts";
import { systemCommands } from "./system.ts";
import { workCommands } from "./work.ts";

export const commands: readonly Command[] = [
  ...readCommands,
  ...workCommands,
  ...publishCommands,
  ...documentCommands,
  ...systemCommands,
  ...pluginCommands,
  hookCommand,
];
