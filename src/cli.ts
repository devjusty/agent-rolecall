import { homedir } from 'node:os';
import { agentBrowserAdapter as agentBrowser } from './adapters/agent-browser.js';
import { ampAdapter as amp } from './adapters/amp.js';
import { antigravityAdapter as antigravity } from './adapters/antigravity.js';
import { antigravityCliAdapter as antigravityCli } from './adapters/antigravity-cli.js';
import { antigravityIdeAdapter as antigravityIde } from './adapters/antigravity-ide.js';
import { archonAdapter as archon } from './adapters/archon.js';
import { beadsAdapter as beads } from './adapters/beads.js';
import { claudeAdapter as claude } from './adapters/claude.js';
import { claudeDesktopAdapter as claudeDesktop } from './adapters/claude-desktop.js';
import { clineAdapter as cline } from './adapters/cline.js';
import { coderabbitAdapter as coderabbit } from './adapters/coderabbit.js';
import { codexAdapter as codex } from './adapters/codex.js';
import { copilotAdapter as copilot } from './adapters/copilot.js';
import { crushAdapter as crush } from './adapters/crush.js';
import { cursorAdapter as cursor } from './adapters/cursor.js';
import { cursorAgentAdapter as cursorAgent } from './adapters/cursor-agent.js';
import { devinAdapter as devin } from './adapters/devin.js';
import { eccAdapter as ecc } from './adapters/ecc.js';
import { fallowAdapter as fallow } from './adapters/fallow.js';
import { fxAdapter as fx } from './adapters/fx.js';
import { geminiAdapter as gemini } from './adapters/gemini.js';
import { genericAdapter as generic } from './adapters/generic.js';
import { gooseAdapter as goose } from './adapters/goose.js';
import { grokAdapter as grok } from './adapters/grok.js';
import { gsdAdapter as gsd } from './adapters/gsd.js';
import { headroomAdapter as headroom } from './adapters/headroom.js';
import { headroomDesktopAdapter as headroomDesktop } from './adapters/headroom-desktop.js';
import { herdrAdapter as herdr } from './adapters/herdr.js';
import { impeccableAdapter as impeccable } from './adapters/impeccable.js';
import { kiroAdapter as kiro } from './adapters/kiro.js';
import { lmstudioAdapter as lmstudio } from './adapters/lmstudio.js';
import { lspAdapter as lsp } from './adapters/lsp.js';
import { ollamaAdapter as ollama } from './adapters/ollama.js';
import { omoAdapter as omo } from './adapters/omo.js';
import { opencodeAdapter as opencode } from './adapters/opencode.js';
import { opencodeDesktopAdapter as opencodeDesktop } from './adapters/opencode-desktop.js';
import { reactDoctorAdapter as reactDoctor } from './adapters/react-doctor.js';
import { router9Adapter as router9 } from './adapters/router9.js';
import { vscodeAdapter as vscode } from './adapters/vscode.js';
import { vscodeCopilotAdapter as vscodeCopilot } from './adapters/vscode-copilot.js';
import { warpAdapter as warp } from './adapters/warp.js';
import { windsurfAdapter as windsurf } from './adapters/windsurf.js';
import { createReadonlyFs } from './fs.js';
import type { Report, ScanContext } from './model.js';
import { createMetadataProbe } from './probe.js';
import { renderHtml } from './render/html.js';
import { renderJson } from './render/json.js';
import { renderMarkdown } from './render/markdown.js';
import { tilde } from './render/shared.js';
import { renderTerminal } from './render/terminal.js';
import { scan } from './scan.js';
import { dpkgAdapter as dpkg } from './sources/dpkg.js';
import { homebrewAdapter as homebrew } from './sources/homebrew.js';
import { managedAdapter as managed } from './sources/managed.js';
import { npmAdapter as npm } from './sources/npm.js';
import { pnpmAdapter as pnpm } from './sources/pnpm.js';
import { rpmAdapter as rpm } from './sources/rpm.js';
import { type FocusFlag, focusFlags, focusReport } from './view.js';

const usage =
  'Usage: agent-rolecall [--format terminal|json|md|html] [--output PATH] [--audit] [--agents] [--developer-tools] [--skills] [--plugins] [--hooks] [--mcp] [--lsp] [--help] [--version]';

const helpText = `Usage: agent-rolecall [options]

Inventory coding agents and developer tools on this machine. Read-only and offline.

Output:
  --format terminal|json|md|html  Output format (default: terminal)
  --output PATH                   Write the report to PATH instead of stdout
  --audit                         List every finding and add per-tool counts (terminal)

Focus (combine freely; applies to every format):
  --agents                        Only coding agents
  --developer-tools               Only developer tools
  --skills                        Only skills, grouped by tool and scope
  --plugins                       Only plugins
  --hooks                         Only hooks
  --mcp                           Only configured MCP servers
  --lsp                           Only configured LSP servers (also enables LSP scanning)

  Tool flags (--agents, --developer-tools) and component flags (the rest) narrow each other:
  --agents --skills shows only agents' skills. Flags of the same kind add up.

Other:
  -H, -help, --help               Show this help
  --version                       Show the version

Exit codes: 0 success, 1 incomplete scan or unwritable --output, 2 bad usage.

Examples:
  agent-rolecall --audit
  agent-rolecall --agents --skills
  agent-rolecall --mcp --format md --output mcp.md
`;
export type CliIo = {
  stdout(text: string): void;
  stderr(text: string): void;
  writeFile(path: string, text: string): Promise<void>;
  context?: ScanContext;
  columns?: number;
  // ANSI colour and status marks in terminal output; set only for an interactive stdout without NO_COLOR.
  color?: boolean;
  // Transient status on an interactive stderr: called with a message while scanning, then with '' to erase it.
  progress?(text: string): void;
};

const formats = ['terminal', 'json', 'md', 'html'] as const;
type Format = (typeof formats)[number];
type Options = { format: Format; output?: string; expanded: boolean; view: Set<FocusFlag> };
type Exit = { code: number; stdout?: string; stderr?: string };

const help: Exit = { code: 0, stdout: helpText };
// `-help` and `-H` are aliases of `--help`.
const exits: Record<string, Exit> = {
  '--help': help,
  '-help': help,
  '-H': help,
  '--version': { code: 0, stdout: '0.1.2\n' },
};
const focusArgs = new Map(focusFlags.map(flag => [`--${flag}`, flag]));
// A value flag returns the options it sets, or undefined when its value is missing or invalid.
const valueFlags: Record<string, (value: string | undefined) => Partial<Options> | undefined> = {
  '--format': value => ((formats as readonly (string | undefined)[]).includes(value) ? { format: value as Format } : undefined),
  '--output': value => (value ? { output: value } : undefined),
};

const valueHints: Record<string, string> = { '--format': 'one of terminal, json, md, html', '--output': 'a PATH' };

const usageError = (arg: string): string =>
  Object.hasOwn(valueHints, arg) ? `${arg} requires ${valueHints[arg]}` : `Unknown option: ${arg}`;

function parseArgs(argv: string[]): Options | Exit {
  const options: Options = { format: 'terminal', expanded: false, view: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (Object.hasOwn(exits, arg)) return exits[arg];
    if (arg === '--audit') {
      options.expanded = true;
      continue;
    }
    const focus = focusArgs.get(arg);
    if (focus) {
      options.view.add(focus);
      continue;
    }
    const parsed = Object.hasOwn(valueFlags, arg) ? valueFlags[arg](argv[i + 1]) : undefined;
    if (!parsed) return { code: 2, stderr: `${usage}\n${usageError(arg)}\n` };
    Object.assign(options, parsed);
    i++;
  }
  return options;
}

// Source adapters first so catalog packages are known before agent and footprint adapters merge their evidence.
const adapters = [
  homebrew,
  npm,
  pnpm,
  dpkg,
  rpm,
  managed,
  claude,
  claudeDesktop,
  opencode,
  opencodeDesktop,
  codex,
  cursor,
  cursorAgent,
  windsurf,
  vscode,
  devin,
  grok,
  cline,
  fx,
  crush,
  gemini,
  antigravity,
  antigravityIde,
  antigravityCli,
  copilot,
  vscodeCopilot,
  goose,
  amp,
  kiro,
  warp,
  coderabbit,
  fallow,
  ecc,
  omo,
  router9,
  headroom,
  herdr,
  headroomDesktop,
  agentBrowser,
  archon,
  beads,
  gsd,
  impeccable,
  reactDoctor,
  ollama,
  lmstudio,
  generic,
];

function render(report: Report, options: Options, columns?: number, color?: boolean): string {
  if (options.format === 'json') return renderJson(report);
  if (options.format === 'md') return renderMarkdown(report);
  if (options.format === 'html') return renderHtml(report);
  if (options.output) return renderTerminal(report, options.expanded);
  return renderTerminal(report, options.expanded, columns, color);
}

// Cuts the status line so it never wraps (a wrapped line would leave its first rows behind when erased). Non-ASCII
// characters count as two cells, which may cut early but never overflows; too narrow a terminal gets no line.
export function fitStatusLine(status: string, columns?: number): string {
  // Control characters (a newline or tab in a folder name) would break the single-line status: show them as '?'.
  const isControl = (code: number): boolean => code < 0x20 || (code >= 0x7f && code < 0xa0);
  const chars = [...status].map(ch => (isControl(ch.codePointAt(0) ?? 0) ? '?' : ch));
  const text = chars.join('');
  if (!columns) return text;
  const cells = (ch: string): number => ((ch.codePointAt(0) ?? 0) < 0x80 ? 1 : 2);
  if (chars.reduce((sum, ch) => sum + cells(ch), 0) < columns) return text;
  if (columns < 8) return '';
  let out = '';
  let used = 0;
  for (const ch of chars) {
    if (used + cells(ch) > columns - 4) break;
    out += ch;
    used += cells(ch);
  }
  return `${out}...`;
}

// The transient status line: the two places scanned, home and the current directory, with home shortened to ~.
function rollCallLine(context: ScanContext): string {
  const home = tilde(context.home, context.home);
  const where = context.cwd === context.home ? home : `${home} and ${tilde(context.cwd, context.home)}`;
  return `Roll call: checking who's here in ${where}...`;
}

export async function run(argv: string[], io: CliIo): Promise<number> {
  const parsed = parseArgs(argv);
  if ('code' in parsed) {
    if (parsed.stdout) io.stdout(parsed.stdout);
    if (parsed.stderr) io.stderr(parsed.stderr);
    return parsed.code;
  }
  try {
    const context = io.context || {
      home: homedir(),
      cwd: process.cwd(),
      platform: process.platform,
      env: process.env,
      fs: createReadonlyFs(),
      probe: createMetadataProbe(process.env),
    };
    io.progress?.(rollCallLine(context));
    // --lsp is opt-in: without it the LSP adapter never runs, so default reports are unchanged.
    const report = await scan(context, parsed.view.has('lsp') ? [...adapters, lsp] : adapters);
    io.progress?.('');
    // The exit code comes from the full scan, so a focus view never hides an incomplete scan.
    const code = report.findings.some(finding => finding.code === 'scan-incomplete') ? 1 : 0;
    const text = render(focusReport(report, parsed.view), parsed, io.columns, io.color);
    if (parsed.output) await io.writeFile(parsed.output, text);
    else io.stdout(text);
    return code;
  } catch {
    io.progress?.('');
    io.stderr('Inventory could not complete.\n');
    return 1;
  }
}
