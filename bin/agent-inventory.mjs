#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { run } from '../dist/src/cli.js';

process.stdout.on('error', error => {
  if (error.code === 'EPIPE') {
    process.exitCode = 0;
    return;
  }
  throw error;
});

process.exitCode = await run(process.argv.slice(2), {
  stdout: text => process.stdout.write(text),
  stderr: text => process.stderr.write(text),
  writeFile,
  columns: process.stdout.isTTY ? process.stdout.columns : undefined,
});
