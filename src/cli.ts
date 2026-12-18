import { homedir } from 'node:os';
import { createReadonlyFs } from './fs.js';
import { createMetadataProbe } from './probe.js';
import { scan } from './scan.js';
import { renderTerminal } from './render/terminal.js';
import { renderJson } from './render/json.js';
import { renderMarkdown } from './render/markdown.js';
import { renderHtml } from './render/html.js';
import { homebrewAdapter as homebrew } from './sources/homebrew.js';
import { npmAdapter as npm } from './sources/npm.js';
import { pnpmAdapter as pnpm } from './sources/pnpm.js';
import { dpkgAdapter as dpkg } from './sources/dpkg.js';
import { rpmAdapter as rpm } from './sources/rpm.js';
import { managedAdapter as managed } from './sources/managed.js';
import { claudeAdapter as claude } from './adapters/claude.js';
import { opencodeAdapter as opencode } from './adapters/opencode.js';
import { codexAdapter as codex } from './adapters/codex.js';
import { cursorAdapter as cursor } from './adapters/cursor.js';
import { windsurfAdapter as windsurf } from './adapters/windsurf.js';
import { devinAdapter as devin } from './adapters/devin.js';
import { grokAdapter as grok } from './adapters/grok.js';
import { clineAdapter as cline } from './adapters/cline.js';
import { fxAdapter as fx } from './adapters/fx.js';
import { crushAdapter as crush } from './adapters/crush.js';
import { geminiAdapter as gemini } from './adapters/gemini.js';
import { antigravityAdapter as antigravity } from './adapters/antigravity.js';
import { eccAdapter as ecc } from './adapters/ecc.js';
import { router9Adapter as router9 } from './adapters/router9.js';
import { headroomAdapter as headroom } from './adapters/headroom.js';
import { headroomDesktopAdapter as headroomDesktop } from './adapters/headroom-desktop.js';
import { archonAdapter as archon } from './adapters/archon.js';
import { beadsAdapter as beads } from './adapters/beads.js';
import { gsdAdapter as gsd } from './adapters/gsd.js';
import { ollamaAdapter as ollama } from './adapters/ollama.js';
import { lmstudioAdapter as lmstudio } from './adapters/lmstudio.js';
import { omoAdapter as omo } from './adapters/omo.js';
import { copilotAdapter as copilot } from './adapters/copilot.js';
import { gooseAdapter as goose } from './adapters/goose.js';
import { ampAdapter as amp } from './adapters/amp.js';
import { kiroAdapter as kiro } from './adapters/kiro.js';
import { genericAdapter as generic } from './adapters/generic.js';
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

