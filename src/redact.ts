import type { Report } from './model.js';

const MARKER = '[REDACTED]';

function safe(value: string, key: string): string {
  if (
    /(?:command|secret|password|token|authorization|api[_-]?key|credential)/i.test(key) ||
    /(?:^|\s)(?:curl|bash|sh|node|python|powershell)\s|(?:Bearer\s+\S+)|(?:\b(?:sk-|ghp_|github_pat_)[\w-]+)/i.test(value)
  )
    return MARKER;
  if (/\/\.env(?:[/?]|$)|\\\.env(?:[\\?]|$)/i.test(value)) return MARKER;
  return value
    .replace(/(?:git\+)?https?:\/\/[^\s<>"']+/gi, MARKER)
    .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, `$1${MARKER}@`)
    .replace(/([?&](?:token|key|secret|password|authorization)=)[^&\s]+/gi, `$1${MARKER}`)
    .replace(/(\b(?:token|api[_-]?key|password|secret|authorization)\s*[:=]\s*)[^\s&,;]+/gi, `$1${MARKER}`);
}

export function sanitizeReport(report: Report): Report {
  function visit(value: unknown, key = ''): unknown {
    if (typeof value === 'string') return safe(value, key);
    if (Array.isArray(value)) return value.map(item => visit(item, key));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, visit(item, name)]));
    }
    return value;
  }
  return visit(report) as Report;
}
