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
import type { Adapter } from './model.js';
import { dpkgAdapter as dpkg } from './sources/dpkg.js';
import { homebrewAdapter as homebrew } from './sources/homebrew.js';
import { managedAdapter as managed } from './sources/managed.js';
import { npmAdapter as npm } from './sources/npm.js';
import { pnpmAdapter as pnpm } from './sources/pnpm.js';
import { rpmAdapter as rpm } from './sources/rpm.js';

// Source adapters first so catalog packages are known before agent and footprint adapters merge their evidence.
const adapters: Adapter[] = [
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

// --lsp is opt-in: without it the LSP adapter never runs, so default reports are unchanged.
export const adaptersFor = (withLsp: boolean): Adapter[] => (withLsp ? [...adapters, lsp] : adapters);
