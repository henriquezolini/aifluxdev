#!/usr/bin/env node
import { run } from "../dist/main.js";

const { code, text } = await run(process.argv.slice(2), process.env, process.cwd());
process.exitCode = code;
if (text) process.stdout.write(`${text}\n`);
