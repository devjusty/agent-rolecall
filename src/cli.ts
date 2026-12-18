import { homedir } from 'node:os';
import { createReadonlyFs } from './fs.js';
import { createMetadataProbe } from './probe.js';
import { scan } from './scan.js';
import { renderTerminal } from './render/terminal.js';
import { renderJson } from './render/json.js';
import { renderMarkdown } from './render/markdown.js';
import { renderHtml } from './render/html.js';
import { adapter as homebrew } from './sources/homebrew.js';
import { adapter as npm } from './sources/npm.js';
import { adapter as pnpm } from './sources/pnpm.js';
import { adapter as dpkg } from './sources/dpkg.js';
import { adapter as rpm } from './sources/rpm.js';
import { adapter as managed } from './sources/managed.js';
import { adapter as claude } from './adapters/claude.js';
import { adapter as opencode } from './adapters/opencode.js';
import { adapter as codex } from './adapters/codex.js';
import { adapter as cursor } from './adapters/cursor.js';
import { adapter as windsurf } from './adapters/windsurf.js';
import { adapter as devin } from './adapters/devin.js';
import { adapter as grok } from './adapters/grok.js';
import { adapter as cline } from './adapters/cline.js';
import { adapter as fx } from './adapters/fx.js';
import { adapter as crush } from './adapters/crush.js';
import { adapter as gemini } from './adapters/gemini.js';
import { adapter as antigravity } from './adapters/antigravity.js';
import { adapter as ecc } from './adapters/ecc.js';
import { adapter as router9 } from './adapters/router9.js';
import { adapter as headroom } from './adapters/headroom.js';
import { adapter as headroomDesktop } from './adapters/headroom-desktop.js';
import { adapter as archon } from './adapters/archon.js';
import { adapter as beads } from './adapters/beads.js';
import { adapter as gsd } from './adapters/gsd.js';
import { adapter as ollama } from './adapters/ollama.js';
import { adapter as lmstudio } from './adapters/lmstudio.js';
import { adapter as omo } from './adapters/omo.js';
import { adapter as copilot } from './adapters/copilot.js';
import { adapter as goose } from './adapters/goose.js';
import { adapter as amp } from './adapters/amp.js';
import { adapter as kiro } from './adapters/kiro.js';
import { adapter as generic } from './adapters/generic.js';
import type { ScanContext } from './model.js';

const usage = 'Usage: agent-inventory [--format terminal|json|md|html] [--output PATH] [--audit] [--skills] [--help] [--version]';
export type CliIo = {
  stdout(text: string): void;
  stderr(text: string): void;
  writeFile(path: string, text: string): Promise<void>;
  context?: ScanContext;
  columns?: number;
};

export async function run(argv: string[], io: CliIo): Promise<number> {
  let format: 'terminal' | 'json' | 'md' | 'html' = 'terminal';
  let output: string | undefined;
  let expanded = false;
  let skills = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help') { io.stdout(`${usage}\n`); return 0; }
    if (arg === '--version') { io.stdout('0.0.1\n'); return 0; }
    if (arg === '--audit') { expanded = true; continue; }
    if (arg === '--skills') { skills = true; continue; }
    if (arg === '--format' && ['terminal','json','md','html'].includes(argv[i + 1])) {
      format = argv[++i] as 'terminal' | 'json' | 'md' | 'html'; continue;
    }
    if (arg === '--output' && argv[i + 1]) { output = argv[++i]; continue; }
    io.stderr(`${usage}\nUnknown or incomplete option: ${arg}\n`); return 2;
  }
  try {
    const context = io.context || { home: homedir(), cwd: process.cwd(), platform: process.platform,
      env: process.env, fs: createReadonlyFs(), probe: createMetadataProbe(process.env) };
    const report = await scan(context, [homebrew, npm, pnpm, dpkg, rpm, managed, claude, opencode, codex,
      cursor, windsurf, devin, grok, cline, fx, crush, gemini, antigravity, copilot, goose, amp, kiro, ecc, omo, router9, headroom, headroomDesktop, archon, beads, gsd, ollama, lmstudio, generic]);
    const text = format === 'json' ? renderJson(report) : format === 'md' ? renderMarkdown(report)
      : format === 'html' ? renderHtml(report) : renderTerminal(report, expanded, skills, output ? undefined : io.columns);
    if (output) await io.writeFile(output, text);
    else io.stdout(text);
    return report.findings.some(finding => finding.code === 'scan-incomplete') ? 1 : 0;
  } catch {
    io.stderr('Inventory could not complete.\n');
    return 1;
  }
}

