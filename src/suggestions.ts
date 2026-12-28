// What to do about each finding, by its code. Fixed text: nothing from a scanned file, and no command line, which
// `sanitizeReport()` would redact.
export const suggestions: Record<string, string> = {
  'adapter-error': 'Run the scan again. If it still fails, please report it as a bug in agent-rolecall.',
  'ambiguous-executable': 'Check which program this is. More than one tool uses this name.',
  'dead-launcher': 'Remove the link, or install the tool again.',
  'duplicate-install': 'Keep one and uninstall the others, so updates reach the copy you use.',
  'duplicate-plugin': 'Turn off the ones you do not need.',
  'duplicate-skill': 'Keep one copy, unless one is meant to replace the other. Run with --skills to see where each one is.',
  'empty-config': 'Delete the file if you do not need it.',
  'extra-package-copy': 'Uninstall that copy if the launcher you use is a separate install.',
  'leftover-node-versions':
    'If you no longer use that version manager, remove the folder. First reinstall any tool you still need from it in the Node.js you use.',
  'malformed-config': 'Fix the syntax. Until then the tool may ignore the whole file.',
  'malformed-package-metadata': 'Reinstall the package.',
  'mcp-command-missing': 'Install the program, correct the command, or turn the server off.',
  'missing-reference': 'Restore the missing file, or remove the entry that points to it.',
  'package-not-on-path':
    'Install the package in the Node.js you use, or remove the old copy. If you still use its version manager, you can switch to that version.',
  'package-source-unavailable': 'Nothing to do if you do not use this package manager. Otherwise its packages may be missing here.',
  'package-source-unreadable': 'Check that your account can read this folder.',
  'scan-incomplete': 'Run the scan again. If it still fails, please report it as a bug in agent-rolecall.',
  'skill-link-outside-roots': 'Nothing to do if you made this link. Otherwise check where it leads.',
  'unreadable-config': 'Check that your account can read this file, and that it is not unusually large.',
  'unreadable-directory': 'Check that your account can read this folder.',
};
