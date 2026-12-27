// What a piece of evidence or a tool footprint rests on.
export type Basis = 'executable' | 'package' | 'extension' | 'config' | 'instructions' | 'skills' | 'plugins' | 'hooks' | 'rules' | 'data';

export type Evidence = {
  path: string;
  detector: string;
  confidence: 'confirmed' | 'inferred';
  scope: 'user' | 'project' | 'system';
  kind: 'executable' | 'extension' | 'config' | 'directory' | 'package';
  role?: Basis;
  // For npm packages: the Node.js install that holds the package. `active`: its global bin folder is on PATH.
  node?: NodeOrigin;
};

export type NodeOrigin = {
  manager: 'system' | 'nvm' | 'fnm' | 'mise' | 'asdf' | 'nodenv' | 'nvm-windows';
  version?: string;
  active?: boolean;
};

export type Component = {
  kind: 'skill' | 'hook' | 'plugin' | 'cli' | 'config' | 'mcp' | 'lsp';
  name: string;
  source: Evidence;
  profile?: string;
  referencedPath?: string;
  status?: 'present' | 'missing' | 'unverified';
  linkTarget?: string;
  // Turned off in the tool's own configuration; absent when it is on or the state is not known.
  disabled?: true;
};

export type Tool = {
  id: string;
  name: string;
  category: 'agent' | 'developer-tool';
  installed: boolean;
  footprint: boolean;
  evidence: Evidence[];
  components: Component[];
  capabilities: string[];
  version?: string;
  installSources: string[];
  basis?: Basis[];
  // Second category of a tool that is both (e.g. Warp: agent and terminal; Grok Build: agent and editor), from the catalog; absent otherwise.
  alsoCategory?: Tool['category'];
};

// A finding as an adapter raises it: about one tool (`toolId`), or scan-wide when absent.
export type AdapterFinding = {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  toolId?: string;
  path?: string;
  // Component kinds this finding is about, set where it is created; absent for tool-level and scan-wide findings.
  kinds?: Component['kind'][];
};

// A reported finding. Identical findings from several tools (e.g. a malformed file they all read) are merged
// into one, with `toolIds` listing each tool, sorted; absent for scan-wide findings.
// `suggestion` says what to do about it, as fixed text for its code.
export type Finding = Omit<AdapterFinding, 'toolId'> & { toolIds?: string[]; suggestion?: string };

export type Comparison = {
  tools: {
    id: string;
    installed: boolean;
    footprint: boolean;
    capabilities: string[];
    findings: Record<Finding['severity'], number>;
  }[];
};

export type Report = {
  schemaVersion: 1;
  generatedAt: string;
  scope: { home: string; cwd: string; platform: string };
  tools: Tool[];
  findings: Finding[];
  comparison: Comparison;
  // Active focus flags (sorted, without dashes) when the report was narrowed; absent for a full report.
  view?: string[];
};

export type ReadResult<T> = { value?: T; error?: 'unreadable' | 'too-large' };
export type ReadonlyFs = {
  stat(path: string): Promise<ReadResult<'file' | 'directory'>>;
  readText(path: string): Promise<ReadResult<string>>;
  list(path: string): Promise<ReadResult<string[]>>;
  // Symlink entries of a directory as name + raw link target. Data only: links are never followed or opened.
  links(path: string): Promise<ReadResult<{ name: string; target: string }[]>>;
  // Raw target of one symlink. Data only: never followed or opened. Empty when `path` is not a symlink.
  readLink(path: string): Promise<ReadResult<string>>;
  findOnPath(name: string, context: Pick<ScanContext, 'env' | 'platform'>): Promise<string[]>;
  // The places `findOnPath` looks in that hold a symlink to nothing.
  deadLinks(name: string, context: Pick<ScanContext, 'env' | 'platform'>): Promise<string[]>;
};
export type MetadataProbe = {
  run(source: 'homebrew' | 'npm' | 'pnpm' | 'dpkg' | 'rpm'): Promise<{ stdout: string; error?: string }>;
};
export type ScanContext = {
  home: string;
  cwd: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  fs: ReadonlyFs;
  probe: MetadataProbe;
};
export type Adapter = {
  id: string;
  // `covered` names package managers whose global packages were completely read from disk, even if no known tool was found.
  scan(context: ScanContext): Promise<{ tools: Tool[]; findings: AdapterFinding[]; covered?: string[] }>;
};
