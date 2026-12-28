import { homedir } from 'node:os';
import { createReadonlyFs } from './fs.js';
import type { Report, ScanContext } from './model.js';
import { createMetadataProbe } from './probe.js';
import { adaptersFor } from './registry.js';
import { renderHtml } from './render/html.js';
import { renderJson } from './render/json.js';
import { renderMarkdown } from './render/markdown.js';
import { tilde } from './render/shared.js';
import { renderTerminal } from './render/terminal.js';
import { scan } from './scan.js';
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
      node: { version: process.version, path: process.execPath },
    };
    io.progress?.(rollCallLine(context));
    const report = await scan(context, adaptersFor(parsed.view.has('lsp')));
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
