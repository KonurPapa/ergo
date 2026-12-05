/**
 * Shared command allow/deny policy evaluator used by both the in-app tool executor
 * (`src/lib/agentPipeline/toolExecutor.ts`) and Bridge (`/api/mcp/tools/call`).
 */

function patternMatchesCommand(normCmd: string, rawPattern: string): boolean {
  const pat = rawPattern.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!pat) return false;
  if (pat.includes('*') || pat.includes('?')) {
    const escaped = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    try {
      return new RegExp(`^${escaped}$`).test(normCmd);
    } catch {
      return false;
    }
  }
  return normCmd === pat || normCmd.startsWith(`${pat} `);
}

function hasShellControlOp(cmd: string): boolean {
  return /(&&|\|\||[;|`\n]|\$\()/.test(cmd);
}

/**
 * Evaluates user-configured allow/deny patterns for `run_command`.
 * Deny patterns ALWAYS win (including against allow patterns and `'bypass'` permission mode).
 */
export function evaluateCommandPolicy(
  command: string,
  allowPatterns?: string[],
  denyPatterns?: string[]
): 'deny' | 'allow' | 'ask' {
  const norm = String(command || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!norm) return 'ask';

  const denyList = (denyPatterns || []).map((p) => p.trim()).filter(Boolean);
  for (const pat of denyList) {
    const lowPat = pat.toLowerCase().replace(/\s+/g, ' ');
    if (patternMatchesCommand(norm, pat) || norm.includes(lowPat.replace(/\*+/g, ''))) {
      // Check glob or substring match for deny patterns so chained attacks (e.g. `echo ok && rm -rf /`) are caught
      if (pat.includes('*') || pat.includes('?')) {
        const subRe = new RegExp(pat.toLowerCase().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.'));
        if (subRe.test(norm)) return 'deny';
      } else if (norm.includes(lowPat)) {
        return 'deny';
      }
    }
  }

  const allowList = (allowPatterns || []).map((p) => p.trim()).filter(Boolean);
  for (const pat of allowList) {
    // Do not auto-approve compound chained shell commands unless the allow pattern explicitly contains the operator.
    if (hasShellControlOp(command) && !hasShellControlOp(pat)) continue;
    if (patternMatchesCommand(norm, pat)) return 'allow';
  }

  return 'ask';
}
