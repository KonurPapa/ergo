import React, { Suspense } from 'react';

// spawnIds this page has already sent a launch for. Re-mounts of the same launch (card re-opened, view
// toggled) attach to the existing PTY instead of asking the server to start the agent again.
const launchedSpawnIds = new Set<string>();

/** True if this mount may launch the process; false if it should only attach to what already ran. */
export function claimPtyLaunch(spawnId: string | undefined, attachOnly: boolean | undefined): boolean {
  if (attachOnly) return false;
  if (!spawnId) return true;
  if (launchedSpawnIds.has(spawnId)) return false;
  launchedSpawnIds.add(spawnId);
  return true;
}

export interface AgentTerminalProps {
  cmd: string;
  args?: string[];
  cwd: string;
  taskId?: string | number;
  sessionId?: string;
  env?: Record<string, string>;
  forceRestart?: boolean;
  spawnId?: string;
  /**
   * Attach to an existing PTY session by `sessionId` (`{type:'attach'}`) and never start a process. Task-run agents
   * are launched by App over REST, so their terminal views always attach. Without it the legacy `spawn` message is
   * sent (login / onboarding terminals).
   */
  attachOnly?: boolean;
  onExit?: (code: number) => void;
  /** Called once the WS + PTY are ready */
  onReady?: () => void;
  /** Called on a spawn/connection error */
  onError?: (message: string) => void;
  /** If true, sends a kill signal to the PTY on unmount (default: false to keep background sessions alive across view toggles) */
  killOnUnmount?: boolean;
}

const LazyAgentTerminal = React.lazy(() => import('./AgentTerminalImpl'));

export const AgentTerminal: React.FC<AgentTerminalProps> = (props) => {
  const isLightTheme = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light';
  return (
    <Suspense
      fallback={
        <div
          className="agent-terminal-screen"
          style={{
            width: '100%',
            height: '100%',
            background: isLightTheme ? '#f8fafc' : '#0d0f14',
          }}
        />
      }
    >
      <LazyAgentTerminal {...props} />
    </Suspense>
  );
};
