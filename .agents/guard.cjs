// Keep the reviewed source files separate from credentials, history and agent settings.
const fs = require('node:fs');
const path = require('node:path');
const root = fs.realpathSync(path.join(__dirname, '..'));
const sources = new Set([
  'README.md', 'cli.js', 'db.js', 'db.test.js', 'package.json',
  'setup.js', 'status.js', 'sync.js', 'sync.test.js',
]);

function sourceFile(value, cwd) {
  if (typeof value !== 'string' || !value) return false;
  const name = path.basename(value);
  if (!sources.has(name)) return false;
  const target = path.join(root, name);
  // Accept only a bare name at the root or the exact absolute spelling.
  if (value !== target && !(value === name && cwd === root)) return false;
  const stat = fs.lstatSync(target);
  return stat.isFile() && stat.nlink === 1 && fs.realpathSync.native(target) === target;
}

function permitted(agent, event) {
  const cwd = event.cwd;
  if (cwd !== root) return false;
  const name = agent === 'antigravity' ? event.toolCall?.name : event.tool_name;
  const args = agent === 'antigravity' ? event.toolCall?.args : event.tool_input;
  if (!args || typeof args !== 'object') return false;
  if (agent === 'claude' && name === 'PowerShell') {
    // An explicit URL keeps the selected GitHub repository visible at approval.
    const command = args.command;
    return typeof command === 'string' && !/[\r\n]/.test(command) &&
      /^git push https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.git HEAD:refs\/heads\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(command);
  }
  if (agent === 'claude' && ['Read', 'Write', 'Edit'].includes(name)) {
    return sourceFile(args.file_path, cwd);
  }
  if (agent === 'antigravity') {
    if (name === 'view_file') return sourceFile(args.AbsolutePath, cwd);
    if (['write_to_file', 'replace_file_content', 'multi_replace_file_content'].includes(name)) {
      return sourceFile(args.TargetFile, cwd);
    }
  }
  if (agent === 'codex' && name === 'apply_patch') {
    const lines = typeof args.command === 'string' ? args.command.trimEnd().split(/\r?\n/) : [];
    if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') return false;
    let updates = 0;
    for (const line of lines) {
      if (line.startsWith('*** Update File: ')) {
        if (!sourceFile(line.slice('*** Update File: '.length), cwd)) return false;
        updates++;
      } else if (line.trimStart().startsWith('***') || !/^(?:[ +\-]|@@|$)/.test(line)) {
        return false;
      }
    }
    return updates > 0;
  }
  return false;
}

const agent = process.argv[2];
let allow = false;
try {
  allow = permitted(agent, JSON.parse(fs.readFileSync(0, 'utf8')));
} catch {
  // Never include paths, request arguments, or private payloads in diagnostics.
}
const reason = 'Blocked by the ZaloManager project privacy policy.';
const result = agent === 'antigravity'
  ? { decision: allow ? 'allow' : 'deny', ...(allow ? {} : { reason }) }
  : allow ? {} : { hookSpecificOutput: {
      hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason,
    } };
process.stdout.write(JSON.stringify(result));
