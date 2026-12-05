import React, { useState, useEffect, useRef } from 'react';
import { getPref, removePref } from '../lib/userPrefs';
import { type AIProviderId, type UserApiKey } from '../types';
import {
  fetchCliAuthStatus,
  installCli,
  triggerCliLogin,
  testAiConnection,
  type CliAuthStatus,
} from '../lib/aiProviders';
import { AgentTerminal } from './AgentTerminal';
import { ResizableTerminalContainer } from './ResizableTerminalContainer';
import {
  formatMB,
  isLocalModelInstalled,
  useLocalModelInstall,
  type LocalModelMode,
} from './LocalModelSetup';
import { fetchOllamaModels } from '../lib/localModel/client';
import {
  detectBrowserDeviceHint,
  LOCAL_MODEL_TIERS,
  type LocalModelTierId,
} from '../lib/localModel/tiers';
import { type OllamaModelRecommendation } from '../lib/airGap';
import { Badge, Banner } from './ui';
import {
  bridgeClient,
  type BridgeStatus,
  BRIDGE_LAUNCH_URL,
  DEFAULT_BRIDGE_URL,
  getBridgeDownload,
} from '../lib/bridgeClient';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Folder,
  HardDrive,
  Hash,
  Laptop,
  Loader2,
  MoreHorizontal,
  Plug,
  RefreshCw,
  Shield,
  Smartphone,
  Terminal,
} from 'lucide-react';

export interface OnboardingScreenProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveUserKey: (key: Omit<UserApiKey, 'id'> & { id?: string }) => void;
  onResetSubscription?: (cliAgentId: string) => void;
  onCompleteOnboarding: (key?: UserApiKey) => void;
  /** Local AI model preference ('unset' until the user picks or Settings). */
  localModelMode?: LocalModelMode;
  onSetLocalModelMode?: (mode: 'local' | 'cloud') => void;
  /** What "Skip" uses instead, e.g. "Claude Haiku". */
  tinyCloudModelLabel?: string;
}

export type ProviderChoice = 'claude' | 'codex' | 'gemini' | 'other';

interface ProviderConfig {
  id: ProviderChoice;
  name: string;
  subPlan: string;
  iconUrl?: string;
  cli: string;
  cliName: string;
  packageName: string;
  loginArgs: string[];
  keyUrl?: string;
  keyLabel?: string;
}

const PROVIDERS: ProviderConfig[] = [
  {
    id: 'claude',
    name: 'Claude',
    subPlan: 'Pro or Max plan',
    iconUrl: '/icons/providers/anthropic.svg',
    cli: 'claude',
    cliName: 'Claude',
    packageName: '@anthropic-ai/claude-code',
    loginArgs: ['login'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyLabel: 'Anthropic Console',
  },
  {
    id: 'codex',
    name: 'ChatGPT',
    subPlan: 'Plus or Pro plan',
    iconUrl: '/icons/providers/openai.svg',
    cli: 'codex',
    cliName: 'OpenAI Codex CLI',
    packageName: '@openai/codex',
    loginArgs: ['login'],
    keyUrl: 'https://platform.openai.com/api-keys',
    keyLabel: 'OpenAI API keys',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subPlan: 'Google AI plan',
    iconUrl: '/icons/providers/gemini.svg',
    cli: 'agy',
    cliName: 'Antigravity CLI (agy)',
    packageName: 'Antigravity Suite',
    loginArgs: [],
    keyUrl: 'https://aistudio.google.com/apikey',
    keyLabel: 'Google AI Studio',
  },
  {
    id: 'other',
    name: 'Other',
    subPlan: 'Ollama, Grok, Cursor…',
    iconUrl: '',
    cli: '',
    cliName: 'Other provider',
    packageName: '',
    loginArgs: [],
  },
];

const STEPS = ['Desktop helper', 'AI account', 'Local model'] as const;

function installerExpectation(platform?: string): string {
  switch (platform) {
    case 'macOS':
      return 'Open the downloaded .dmg, drag Ergo Desktop Helper into Applications, then open it once. It runs quietly in your menu bar without opening another window.';
    case 'Windows':
      return 'Run the downloaded .exe installer once. It adds a small Ergo icon to your system tray and starts automatically in the background.';
    case 'Linux':
      return 'Make the .AppImage executable (Properties → Permissions → Allow executing) and open it once. Look for the small Ergo icon in your tray.';
    default:
      return 'Install and open Ergo Desktop Helper once. It runs quietly in the background without opening a separate window.';
  }
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  isOpen,
  onClose,
  onSaveUserKey,
  onResetSubscription: _onResetSubscription,
  onCompleteOnboarding,
  localModelMode = 'unset',
  onSetLocalModelMode,
  tinyCloudModelLabel,
}) => {
  const deviceHint = detectBrowserDeviceHint();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [hasRenderedStep, setHasRenderedStep] = useState<number>(-1);

  // Step 0: Desktop Helper state
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>(() => bridgeClient.getStatus());
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [showAccessDetails, setShowAccessDetails] = useState(false);
  const [showAdvancedBridge, setShowAdvancedBridge] = useState(false);
  const [bridgePortInput, setBridgePortInput] = useState<string>(() => {
    try {
      const url = new URL(bridgeClient.getBridgeUrl() || DEFAULT_BRIDGE_URL);
      return url.port || '5173';
    } catch {
      return '5173';
    }
  });
  const [isTestingBridge, setIsTestingBridge] = useState(false);
  const [bridgeConnectError, setBridgeConnectError] = useState<string | null>(null);
  const [copiedBridgeCmd, setCopiedBridgeCmd] = useState(false);

  // Step 1: AI account state — "My subscription" is always the default.
  const [mode, setMode] = useState<'sub' | 'key'>('sub');
  const [provider, setProvider] = useState<ProviderChoice>('claude');
  const [authStatus, setAuthStatus] = useState<CliAuthStatus | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);
  const [isConnectingSubscription, setIsConnectingSubscription] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [geminiTerminalActive, setGeminiTerminalActive] = useState<boolean>(false);
  const [geminiTerminalSessionId, setGeminiTerminalSessionId] = useState<string>(`gemini-auth-${Date.now()}`);
  const [showAdvancedCliConsole, setShowAdvancedCliConsole] = useState(false);
  const [loginAuthUrl, setLoginAuthUrl] = useState<string | null>(null);
  const [connectedUserKey, setConnectedUserKey] = useState<UserApiKey | null>(null);

  // API Key mode
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeyProvider, setApiKeyProvider] = useState<AIProviderId>('anthropic');
  const [isValidatingKey, setIsValidatingKey] = useState(false);
  const [keyValidationError, setKeyValidationError] = useState<string | null>(null);

  // Step 2: Hardware-matched Local model state
  const [ollamaModels, setOllamaModels] = useState<OllamaModelRecommendation[]>([]);
  const localModel = useLocalModelInstall({
    enabled: isOpen && (step === 2 || bridgeStatus.isConnected) && !deviceHint.isMobile,
    onInstalled: () => onSetLocalModelMode?.('local'),
  });
  const [selectedTierChoice, setSelectedTierChoice] = useState<LocalModelTierId | null>(null);
  const [forceOverrideLowEnd, setForceOverrideLowEnd] = useState(false);

  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentProvider = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  useEffect(() => {
    if (isOpen) {
      setStep(0);
      setSlideDir(1);
      setHasRenderedStep(-1);
      setSelectedTierChoice(null);
      setForceOverrideLowEnd(false);
      setShowAdvancedCliConsole(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const unsub = bridgeClient.subscribe((status) => {
      setBridgeStatus(status);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!isOpen || step !== 2 || !bridgeStatus.isConnected) return;
    let alive = true;
    void fetchOllamaModels().then((res) => {
      if (alive && res.available) setOllamaModels(res.models);
    });
    return () => {
      alive = false;
    };
  }, [isOpen, step, bridgeStatus.isConnected]);

  useEffect(() => {
    if (!isOpen || step !== 0 || bridgeStatus.isConnected || !bridgeClient.isHostedWeb() || deviceHint.isMobile) return;
    const timer = setInterval(() => {
      bridgeClient.checkConnection().catch(() => { });
    }, 2500);
    return () => clearInterval(timer);
  }, [isOpen, step, bridgeStatus.isConnected, deviceHint.isMobile]);

  const checkStatus = async (cliName: string) => {
    if (!cliName) {
      setAuthStatus(null);
      return;
    }
    setIsCheckingAuth(true);
    try {
      const isExplicitlyDisconnected = getPref(`ergo_disconnected_${provider}`) === 'true';
      const status = await fetchCliAuthStatus(cliName);
      if (isExplicitlyDisconnected) {
        setAuthStatus({
          ...status,
          isAuthenticated: false,
          userEmail: null,
          message: 'Not connected. Sign in to connect.',
        });
      } else {
        setAuthStatus(status);
        if (status.isAuthenticated) {
          setLoginError(null);
        }
      }
    } catch {
      // Ignored
    } finally {
      setIsCheckingAuth(false);
    }
  };

  useEffect(() => {
    if (isOpen && mode === 'sub' && !deviceHint.isMobile) {
      setLoginError(null);
      if (currentProvider.cli) {
        checkStatus(currentProvider.cli);
      } else {
        setAuthStatus(null);
      }
    }
  }, [isOpen, mode, provider, deviceHint.isMobile]);

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const navigateTo = (nextStep: 0 | 1 | 2) => {
    setSlideDir(nextStep > step ? 1 : -1);
    setStep(nextStep);
  };

  const getFullBridgeUrl = (portStr: string) => {
    const cleanPort = portStr.replace(/\D/g, '').trim();
    if (!cleanPort) return DEFAULT_BRIDGE_URL;
    return `http://localhost:${cleanPort}`;
  };

  const handleTestBridgeConnection = async (overridePort?: string) => {
    const portToUse = overridePort !== undefined ? overridePort : bridgePortInput;
    const targetUrl = getFullBridgeUrl(portToUse);
    bridgeClient.setBridgeUrl(targetUrl);
    setIsTestingBridge(true);
    setBridgeConnectError(null);
    const res = await bridgeClient.checkConnection(targetUrl);
    setIsTestingBridge(false);
    if (!res.success) {
      setBridgeConnectError(res.error || 'Ergo couldn’t reach Ergo Desktop Helper on this computer.');
    } else {
      setBridgeConnectError(null);
    }
  };

  const handleConnectSubscription = async () => {
    if (provider === 'other') {
      navigateTo(2);
      return;
    }

    try {
      removePref(`ergo_disconnected_${provider}`);
    } catch { }

    setIsConnectingSubscription(true);
    setLoginError(null);

    try {
      if (authStatus?.isInstalled && authStatus.isAuthenticated) {
        const newKey: UserApiKey = {
          id: `key_sub_${Date.now()}`,
          name: `${currentProvider.name} (${authStatus?.userEmail || 'Subscription'})`,
          provider: 'cli_subscription',
          apiKey: 'cli_subscription_active',
          authMode: 'cli_subscription',
          cliAgentId: currentProvider.id === 'gemini' ? 'antigravity' : currentProvider.id === 'codex' ? 'codex' : 'claude-code',
          cliExecutionMode: 'interactive',
          model: currentProvider.id === 'gemini' ? 'antigravity' : currentProvider.id === 'codex' ? 'codex' : 'claude-code',
          isConnected: true,
          createdAt: new Date().toISOString(),
        };
        setConnectedUserKey(newKey);
        onSaveUserKey(newKey);
        navigateTo(2);
        return;
      }

      if (!authStatus?.isInstalled) {
        const res = await installCli(currentProvider.cli);
        const refreshed = await fetchCliAuthStatus(currentProvider.cli);
        setAuthStatus(refreshed);

        if (!refreshed.isInstalled && !res.success) {
          setLoginError(res.error || `Ergo couldn’t install ${currentProvider.packageName} automatically. You can switch to an API key above.`);
          setIsConnectingSubscription(false);
          return;
        }
      }

      if (currentProvider.id === 'gemini') {
        setGeminiTerminalActive(true);
        setGeminiTerminalSessionId(`gemini-auth-${Date.now()}`);
      } else {
        const loginRes = await triggerCliLogin(currentProvider.cli);
        if (!loginRes.success || loginRes.error) {
          setLoginError(loginRes.error || `Could not launch sign-in for ${currentProvider.name}.`);
          setIsConnectingSubscription(false);
          return;
        }

        if (loginRes.authUrl) {
          setLoginAuthUrl(loginRes.authUrl);
          const popup = window.open(loginRes.authUrl, 'ai_auth_window', 'width=650,height=750,noopener,noreferrer');
          if (!popup) {
            setLoginError('The browser blocked the sign-in window. Use “Open sign-in window” below.');
          }
        }
      }

      if (pollingRef.current) clearInterval(pollingRef.current);
      const pollStartTime = Date.now();
      pollingRef.current = setInterval(async () => {
        if (Date.now() - pollStartTime > 90_000) {
          if (pollingRef.current) clearInterval(pollingRef.current);
          setIsConnectingSubscription(false);
          setLoginError(`Sign-in is taking longer than expected. Click “Connect ${currentProvider.name}” to try again.`);
          return;
        }

        const st = await fetchCliAuthStatus(currentProvider.cli);
        if (st.isAuthenticated) {
          if (pollingRef.current) clearInterval(pollingRef.current);
          setAuthStatus(st);
          setIsConnectingSubscription(false);
          setLoginError(null);
          setGeminiTerminalActive(false);
          setShowAdvancedCliConsole(false);

          const newKey: UserApiKey = {
            id: `key_sub_${Date.now()}`,
            name: `${currentProvider.name} (${st.userEmail || 'Subscription'})`,
            provider: 'cli_subscription',
            apiKey: 'cli_subscription_active',
            authMode: 'cli_subscription',
            cliAgentId: currentProvider.id === 'gemini' ? 'antigravity' : currentProvider.id === 'codex' ? 'codex' : 'claude-code',
            cliExecutionMode: 'interactive',
            model: currentProvider.id === 'gemini' ? 'antigravity' : currentProvider.id === 'codex' ? 'codex' : 'claude-code',
            isConnected: true,
            createdAt: new Date().toISOString(),
          };
          setConnectedUserKey(newKey);
          onSaveUserKey(newKey);
          navigateTo(2);
        }
      }, 2000);
    } catch (err: any) {
      setLoginError(err.message || 'Sign-in stopped unexpectedly. Try again.');
      setIsConnectingSubscription(false);
    }
  };

  const handleApiKeyChange = (val: string) => {
    setApiKeyInput(val);
    setKeyValidationError(null);
    const trimmed = val.trim();
    if (trimmed.startsWith('sk-ant-')) {
      setApiKeyProvider('anthropic');
    } else if (trimmed.startsWith('sk-proj-') || trimmed.startsWith('sk-')) {
      setApiKeyProvider('openai');
    } else if (trimmed.startsWith('AIzaSy')) {
      setApiKeyProvider('gemini');
    } else if (trimmed.startsWith('http://') || trimmed.includes('11434')) {
      setApiKeyProvider('ollama');
    }
  };

  const handleConnectApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyValidationError('Paste your API key to connect.');
      return;
    }

    setIsValidatingKey(true);
    setKeyValidationError(null);

    try {
      const res = await testAiConnection(apiKeyProvider, { apiKey: trimmed });
      if (!res.success) {
        setKeyValidationError(res.message || 'That key didn’t work. Check it and try again.');
        setIsValidatingKey(false);
        return;
      }

      const newKey: UserApiKey = {
        id: `key_api_${Date.now()}`,
        name: `${currentProvider.name} key`,
        provider: apiKeyProvider,
        apiKey: trimmed,
        authMode: 'api_key',
        model: apiKeyProvider === 'gemini' ? 'gemini-2.5-flash' : undefined,
        isConnected: true,
        createdAt: new Date().toISOString(),
      };

      setConnectedUserKey(newKey);
      onSaveUserKey(newKey);
      if (deviceHint.isMobile) {
        onSetLocalModelMode?.('cloud');
        onCompleteOnboarding(newKey);
      } else {
        navigateTo(2);
      }
    } catch (err: any) {
      setKeyValidationError(err.message || 'Ergo couldn’t reach the provider to verify the key.');
    } finally {
      setIsValidatingKey(false);
    }
  };

  const handleUseCloudModel = () => {
    onSetLocalModelMode?.('cloud');
    handleFinish();
  };

  const handleFinish = () => {
    if (localModel.installRequested && localModel.status?.state === 'installing') {
      onSetLocalModelMode?.('local');
    } else if (localModelMode === 'unset' && !isLocalModelInstalled(localModel.status)) {
      onSetLocalModelMode?.('cloud');
    }
    onCompleteOnboarding(connectedUserKey || undefined);
  };

  // Mobile / Tier 0 fast path: no Desktop Helper or local model download.
  if (deviceHint.isMobile) {
    return (
      <div className="eg-onb" role="dialog" aria-modal="true" aria-label="Browser mode setup">
        <header className="eg-onb-top">
          <span className="eg-onb-brand">
            <span className="eg-brand-mark" aria-hidden="true">E</span>
            Ergo
          </span>
          <button type="button" className="eg-btn eg-btn-ghost" onClick={onClose}>
            Set up later
          </button>
        </header>
        <main className="eg-onb-main">
          <div className="eg-onb-panel is-static">
            <div className="eg-onb-eyebrow">Browser mode · Mobile</div>
            <h1 className="eg-onb-title">Start in browser mode</h1>
            <p className="eg-onb-lede">
              Phones and tablets run Ergo directly in your browser. Desktop Helper and local AI downloads are skipped automatically to protect memory and battery.
            </p>
            <div className="eg-onb-body">
              <div className="eg-onb-spec-card">
                <div className="eg-onb-spec-head">
                  <div className="eg-hstack" style={{ gap: 8 }}>
                    <Smartphone size={16} strokeWidth={1.75} style={{ color: 'var(--ink-subtle)' }} />
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>
                      Local downloads skipped automatically
                    </span>
                  </div>
                  <Badge tone="neutral">Tier 0 · 0 MB</Badge>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  You can manage tasks, notes, and schedules right now, or paste an optional API key below to run agents in your browser.
                </div>
              </div>

              <label className="eg-field">
                <span className="eg-field-label">Optional API key (Claude, ChatGPT, or Gemini)</span>
                <input
                  className={`eg-input eg-input-mono ${keyValidationError ? 'is-invalid' : ''}`}
                  style={{ height: 40 }}
                  type="password"
                  placeholder="Paste an API key or leave blank to explore first"
                  value={apiKeyInput}
                  onChange={(e) => handleApiKeyChange(e.target.value)}
                />
                {keyValidationError && (
                  <span className="eg-field-error" role="alert">
                    <AlertCircle size={13} strokeWidth={1.75} />
                    {keyValidationError}
                  </span>
                )}
              </label>
            </div>
            <div className="eg-onb-foot">
              <button
                type="button"
                className="eg-btn eg-btn-ghost eg-btn-lg"
                onClick={handleUseCloudModel}
              >
                Skip key
              </button>
              <span className="eg-spacer" />
              <button
                type="button"
                className="eg-btn eg-btn-primary eg-btn-lg"
                disabled={isValidatingKey}
                onClick={() => {
                  if (apiKeyInput.trim()) void handleConnectApiKey();
                  else handleUseCloudModel();
                }}
              >
                {isValidatingKey && <Loader2 size={14} strokeWidth={2} className="spin-animate" />}
                {apiKeyInput.trim() ? 'Save key and open workspace' : 'Open the workspace'}
                <ArrowRight size={16} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Desktop Helper state helpers
  const isBridgeOk = bridgeStatus.isConnected;
  const bridgeDownload = getBridgeDownload();
  const isHosted = bridgeClient.isHostedWeb();
  const showSafariWarning = deviceHint.isSafari && isHosted && !isBridgeOk;
  const isPermBlocked = bridgeStatus.diagnosis === 'permission-denied';
  const isPermWaiting = Boolean(bridgeStatus.awaitingPermission || bridgeStatus.diagnosis === 'permission-prompt');
  const activeGuideStep = isBridgeOk ? 4 : isPermWaiting || isPermBlocked ? 3 : downloadStarted ? 2 : 1;

  const bridgePort = (() => {
    try {
      const url = new URL(bridgeStatus.url || bridgeClient.getBridgeUrl() || DEFAULT_BRIDGE_URL);
      return url.port || '5173';
    } catch {
      return '5173';
    }
  })();
  const appFolder = bridgeStatus.appDir || '';
  const launchCmd = appFolder ? `cd "${appFolder}" && npm run dev` : `ergo-bridge start --port ${bridgePort}`;

  // Step 2: Hardware specs & local tier helpers
  const specs = localModel.hardware?.specs;
  const backend = specs?.hasMetal ? 'metal' : specs?.hasVulkan ? 'vulkan' : 'cpu';
  const backendLabel = backend === 'metal' ? 'Apple Metal' : backend === 'vulkan' ? 'Vulkan GPU' : 'CPU';
  const rawRecTier: LocalModelTierId =
    localModel.hardware?.recommendation.tier ??
    localModel.status?.recommendedTier ??
    (deviceHint.deviceMemoryGb !== null && deviceHint.deviceMemoryGb < 8 ? 0 : 1);
  const canPowerGpu = Boolean(specs ? specs.hasMetal || specs.hasVulkan : false);
  const chosenTier: LocalModelTierId =
    selectedTierChoice !== null
      ? selectedTierChoice
      : forceOverrideLowEnd && rawRecTier === 0
        ? 1
        : rawRecTier;
  const isAboveRecommended = chosenTier > rawRecTier;
  const chosenSpec = LOCAL_MODEL_TIERS[chosenTier];
  const runtimeBytes = localModel.status?.sizes.runtimeBytes ?? 23_788_288;
  const chosenDownloadBytes = chosenTier === 0 ? 0 : chosenSpec.sizeBytes + runtimeBytes;

  const isModelInstalled = isLocalModelInstalled(localModel.status);
  const isModelBusy = localModel.status?.state === 'installing' || localModel.busy === 'install';
  const modelBytesDone = localModel.status?.bytesDone ?? 0;
  const modelBytesTotal = localModel.status?.bytesTotal || chosenDownloadBytes || 491_400_064;
  const modelPct = modelBytesTotal > 0 ? Math.max(0, Math.min(100, Math.round((modelBytesDone / modelBytesTotal) * 100))) : 0;

  const isPanelStatic = hasRenderedStep === step;

  const specsSummaryText = specs
    ? `${specs.totalRamGb} GB RAM · ${specs.gpuName ? `${specs.gpuName} (${backendLabel})` : `${specs.cpuCores} CPU cores`}${specs.freeDiskGb > 0 ? ` · ${specs.freeDiskGb} GB free` : ''}`
    : `${deviceHint.deviceMemoryGb ? `~${deviceHint.deviceMemoryGb} GB RAM · ` : ''}${deviceHint.cpuCores} CPU cores (desktop helper offline)`;

  const tierReasonText =
    localModel.hardware?.recommendation.reason ??
    (chosenTier === 0
      ? deviceHint.reason || 'Skipping local download for this device.'
      : chosenSpec.summary);

  return (
    <div className="eg-onb" role="dialog" aria-modal="true" aria-label="First-run setup">
      <header className="eg-onb-top">
        <span className="eg-onb-brand">
          <span className="eg-brand-mark" aria-hidden="true">E</span>
          Ergo
        </span>
        <button type="button" className="eg-btn eg-btn-ghost" id="skipall" onClick={onClose}>
          Set up later
        </button>
      </header>

      <main className="eg-onb-main">
        <nav className="eg-onb-steps" aria-label="Setup steps" id="steps">
          {STEPS.map((s, i) => {
            const isDone = i < step;
            const isCurrent = i === step;
            const className = `eg-onb-step ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}`.trim();
            return (
              <button
                key={s}
                type="button"
                className={className}
                data-go={i}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => {
                  if (isDone) navigateTo(i as 0 | 1 | 2);
                }}
              >
                <span className="eg-onb-bar">
                  <i />
                </span>
                {i + 1} · {s}
              </button>
            );
          })}
        </nav>

        <div id="panel">
          <div className={`eg-onb-panel ${isPanelStatic ? 'is-static' : slideDir < 0 ? 'is-back' : ''}`} key={step}>
            {/* ──────── STEP 1: Desktop helper ──────── */}
            {step === 0 && (
              <>
                <div className="eg-onb-eyebrow">Step 1 of 3</div>
                <h1 className="eg-onb-title">Connect Ergo Desktop Helper</h1>
                <p className="eg-onb-lede">
                  The Desktop Helper runs in the background on your computer so Ergo can use folders you give it access to.
                </p>

                <div className="eg-onb-body">
                  {/* Upfront 3-node privacy map */}
                  <div className="eg-onb-trust" aria-label="How local connections work">
                    <div className="eg-onb-trust-item">
                      <Folder strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <div className="eg-onb-trust-title">Files stay on disk</div>
                        <div className="eg-onb-trust-sub">Only accesses folders you allow.</div>
                      </div>
                    </div>
                    <div className="eg-onb-trust-item">
                      <Laptop strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <div className="eg-onb-trust-title">Helper runs locally</div>
                        <div className="eg-onb-trust-sub">Private loopback on 127.0.0.1.</div>
                      </div>
                    </div>
                    <div className="eg-onb-trust-item">
                      <Cpu strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <div className="eg-onb-trust-title">Only prompts leave</div>
                        <div className="eg-onb-trust-sub">Sent directly to your AI account.</div>
                      </div>
                    </div>
                  </div>

                  {/* Proactive Safari blocker notice */}
                  {showSafariWarning && (
                    <Banner
                      tone="warning"
                      title="Safari blocks local desktop connections"
                      text="Safari stops websites from talking to apps running on your Mac, so Ergo Desktop Helper cannot connect from this window. Open this page in Chrome, Edge, or Firefox to use the app."
                    />
                  )}

                  {/* Permission blocked recovery */}
                  {isPermBlocked && (
                    <Banner
                      tone="danger"
                      title="Browser blocked Desktop Helper access"
                      text={bridgeClient.describeUnreachable('permission-denied')}
                      actions={
                        <button
                          type="button"
                          className="eg-btn eg-btn-secondary eg-btn-sm"
                          onClick={() => void handleTestBridgeConnection()}
                          disabled={isTestingBridge}
                        >
                          <RefreshCw size={12} strokeWidth={1.75} className={isTestingBridge ? 'spin-animate' : undefined} />
                          Check again
                        </button>
                      }
                    />
                  )}

                  {/* Live status orb card */}
                  <div className="eg-onb-status">
                    <span className={`eg-onb-orb ${isBridgeOk ? 'is-ok' : 'is-searching'}`}>
                      {isBridgeOk ? <Check size={22} strokeWidth={2.25} /> : <Plug size={22} strokeWidth={1.75} />}
                    </span>
                    <div style={{ flex: 1 }}>
                      {isBridgeOk ? (
                        <>
                          <div className="eg-onb-status-title">Ergo Desktop Helper is connected</div>
                          {/* <div className="eg-onb-status-text">
                            Ready on <code>localhost:{bridgePort}</code>
                          </div> */}
                          {/* <div className="eg-onb-status-text">
                            Ready to access folders for your projects.
                          </div> */}
                        </>
                      ) : isPermWaiting ? (
                        <>
                          <div className="eg-onb-status-title">Click Allow in your browser prompt</div>
                          <div className="eg-onb-status-text">
                            Ergo Desktop Helper answered. Choose <strong>Allow</strong> when your browser asks to access apps on this device.
                          </div>
                        </>
                      ) : isPermBlocked ? (
                        <>
                          <div className="eg-onb-status-title">Access blocked in browser settings</div>
                          <div className="eg-onb-status-text">Allow access in the address bar settings above, then check again.</div>
                        </>
                      ) : (
                        <>
                          <div className="eg-onb-status-title">Waiting for Ergo Desktop Helper…</div>
                          <div className="eg-onb-status-text">
                            {bridgeDownload ? (
                              <>
                                Not installed yet?{' '}
                                <a
                                  href={bridgeDownload.url}
                                  download
                                  onClick={() => setDownloadStarted(true)}
                                  style={{ color: 'var(--accent-text)', textDecoration: 'none', fontWeight: 500 }}
                                >
                                  Download for {bridgeDownload.platform}
                                </a>
                              </>
                            ) : (
                              <a href={BRIDGE_LAUNCH_URL} style={{ color: 'var(--accent-text)', textDecoration: 'none', fontWeight: 500 }}>
                                Open Ergo Desktop Helper
                              </a>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Guided 3-micro-step live handoff while not connected */}
                  {!isBridgeOk && (
                    <div className="eg-onb-guide" aria-label="Three steps to connect">
                      <div className={`eg-onb-guide-step ${activeGuideStep === 1 ? 'is-active' : activeGuideStep > 1 ? 'is-done' : ''}`}>
                        <span className="eg-onb-guide-num">{activeGuideStep > 1 ? '✓' : '1'}</span>
                        <div style={{ flex: 1 }}>
                          <div className="eg-onb-guide-title">
                            Download and open the installer{bridgeDownload ? ` (${bridgeDownload.platform})` : ''}
                          </div>
                          <div className="eg-onb-guide-desc">{installerExpectation(bridgeDownload?.platform)}</div>
                          {bridgeDownload && (
                            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <a
                                href={bridgeDownload.url}
                                download
                                onClick={() => setDownloadStarted(true)}
                                className="eg-btn eg-btn-secondary eg-btn-sm"
                                style={{ textDecoration: 'none' }}
                              >
                                <Download size={13} strokeWidth={1.75} />
                                Download for {bridgeDownload.platform}
                              </a>
                              <a
                                href={BRIDGE_LAUNCH_URL}
                                className="eg-btn eg-btn-ghost eg-btn-sm"
                                style={{ textDecoration: 'none' }}
                              >
                                Already installed? Open it
                              </a>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className={`eg-onb-guide-step ${activeGuideStep === 2 ? 'is-active' : activeGuideStep > 2 ? 'is-done' : ''}`}>
                        <span className="eg-onb-guide-num">{activeGuideStep > 2 ? '✓' : '2'}</span>
                        <div style={{ flex: 1 }}>
                          <div className="eg-onb-guide-title">Spot the Ergo icon in your {bridgeDownload?.platform === 'macOS' ? 'menu bar' : 'system tray'}</div>
                          <div className="eg-onb-guide-desc">No separate app window opens. Look for the small square E icon near your clock.</div>
                          <div className="eg-onb-guide-visual" aria-hidden="true">
                            <span>{bridgeDownload?.platform === 'macOS' ? 'Menu bar' : 'System tray'}</span>
                            <svg width="112" height="20" viewBox="0 0 112 20" fill="none">
                              <rect x="0.5" y="0.5" width="111" height="19" rx="4" stroke="currentColor" strokeOpacity="0.35" />
                              <rect x="10" y="4" width="12" height="12" rx="3" fill="var(--ink)" />
                              <text x="16" y="13.5" textAnchor="middle" fill="var(--canvas)" fontSize="9" fontWeight="600" fontFamily="sans-serif">E</text>
                              <circle cx="34" cy="10" r="2.2" fill="var(--success)" />
                              <line x1="46" y1="10" x2="72" y2="10" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" strokeLinecap="round" />
                              <line x1="80" y1="10" x2="100" y2="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" strokeLinecap="round" />
                            </svg>
                          </div>
                        </div>
                      </div>

                      <div className={`eg-onb-guide-step ${activeGuideStep === 3 ? 'is-active' : ''}`}>
                        <span className="eg-onb-guide-num">3</span>
                        <div style={{ flex: 1 }}>
                          <div className="eg-onb-guide-title">Click Allow when your browser asks</div>
                          <div className="eg-onb-guide-desc">
                            Chrome, Edge, and Firefox ask once whether this page can connect to apps on your computer.
                          </div>
                          <div className="eg-onb-guide-visual" aria-hidden="true">
                            <span>Allow access to apps on this device?</span>
                            <span style={{ display: 'inline-flex', gap: 6 }}>
                              <span style={{ padding: '2px 7px', borderRadius: 4, border: '1px solid var(--line-strong)', color: 'var(--ink-subtle)' }}>Block</span>
                              <span style={{ padding: '2px 7px', borderRadius: 4, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 500 }}>Allow</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {bridgeConnectError && !isPermBlocked && (
                    <div style={{ fontSize: 12, color: 'var(--warning)' }}>{bridgeConnectError}</div>
                  )}

                  <div className="eg-onb-disclosures">
                    <button
                      type="button"
                      className="eg-onb-disclose"
                      onClick={() => setShowAccessDetails((prev) => !prev)}
                    >
                      {showAccessDetails ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronRight size={14} strokeWidth={1.75} />}
                      What can Ergo Desktop Helper access?
                    </button>

                    {showAccessDetails && (
                      <div className="eg-onb-facts">
                        <div>
                          <Folder size={14} strokeWidth={1.75} />
                          <span>Only folders you explicitly add to a project, plus Ergo settings in <code>~/.ergo</code>.</span>
                        </div>
                        <div>
                          <Shield size={14} strokeWidth={1.75} />
                          <span>Protected by a local session token on <code>127.0.0.1</code> — zero telemetry or remote uploads.</span>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      className="eg-onb-disclose"
                      id="adv"
                      onClick={() => setShowAdvancedBridge((prev) => !prev)}
                    >
                      {showAdvancedBridge ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronRight size={14} strokeWidth={1.75} />}
                      Advanced: port and launch command
                    </button>

                    {showAdvancedBridge && (
                      <div className="eg-onb-facts">
                        <div style={{ gap: 8, alignItems: 'center' }}>
                          <Hash size={14} strokeWidth={1.75} />
                          <span>Port</span>
                          <input
                            type="text"
                            value={bridgePortInput}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/\D/g, '').slice(0, 5);
                              setBridgePortInput(cleaned);
                              bridgeClient.setBridgeUrl(getFullBridgeUrl(cleaned));
                            }}
                            className="eg-input eg-input-mono"
                            style={{ width: 80, height: 26, padding: '0 6px', fontSize: 12 }}
                            aria-label="Desktop Helper port"
                          />
                          <button
                            type="button"
                            className="eg-btn eg-btn-ghost eg-btn-sm"
                            onClick={() => handleTestBridgeConnection(bridgePortInput)}
                            disabled={isTestingBridge}
                            style={{ height: 26 }}
                          >
                            {isTestingBridge ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                            Check
                          </button>
                        </div>
                        <div style={{ justifyContent: 'space-between' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <Terminal size={14} strokeWidth={1.75} />
                            <code>{launchCmd}</code>
                          </div>
                          <button
                            type="button"
                            className="eg-btn eg-btn-ghost eg-btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(launchCmd);
                              setCopiedBridgeCmd(true);
                              setTimeout(() => setCopiedBridgeCmd(false), 2000);
                            }}
                            style={{ height: 24, fontSize: 11 }}
                          >
                            {copiedBridgeCmd ? <Check size={12} /> : <Copy size={12} />}
                            {copiedBridgeCmd ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* ──────── STEP 2: AI account (My subscription default, API key alternate) ──────── */}
            {step === 1 && (
              <>
                <div className="eg-onb-eyebrow">Step 2 of 3</div>
                <h1 className="eg-onb-title">Choose your AI account</h1>
                <p className="eg-onb-lede">
                  Connect your existing AI subscription, or use a pay-as-you-go API key. You can change or add accounts later.
                </p>

                <div className="eg-onb-body">
                  <div className="eg-seg" role="radiogroup" aria-label="AI connection method" style={{ alignSelf: 'flex-start' }}>
                    <button
                      type="button"
                      className="eg-seg-item"
                      role="radio"
                      data-mode="sub"
                      aria-checked={mode === 'sub'}
                      onClick={() => setMode('sub')}
                    >
                      Subscription
                    </button>
                    <button
                      type="button"
                      className="eg-seg-item"
                      role="radio"
                      data-mode="key"
                      aria-checked={mode === 'key'}
                      onClick={() => setMode('key')}
                    >
                      API key
                    </button>
                  </div>

                  {/* 2x2 Provider tiles */}
                  <div className="eg-onb-tiles" role="radiogroup" aria-label="Provider">
                    {PROVIDERS.map((p) => {
                      const isSelected = p.id === provider;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="eg-onb-tile"
                          role="radio"
                          data-prov={p.id}
                          aria-checked={isSelected}
                          onClick={() => {
                            setProvider(p.id);
                            setLoginError(null);
                            setGeminiTerminalActive(false);
                            setShowAdvancedCliConsole(false);
                            if (p.id === 'claude') setApiKeyProvider('anthropic');
                            else if (p.id === 'codex') setApiKeyProvider('openai');
                            else if (p.id === 'gemini') setApiKeyProvider('gemini');
                          }}
                        >
                          <span className="eg-onb-tile-mark">
                            {p.iconUrl ? (
                              <img src={p.iconUrl} alt="" className="eg-onb-tile-icon" width={20} height={20} />
                            ) : (
                              <MoreHorizontal size={18} strokeWidth={2} style={{ color: 'var(--ink-subtle)' }} />
                            )}
                          </span>
                          <span>
                            <span className="eg-onb-tile-name" style={{ display: 'block' }}>
                              {p.name}
                            </span>
                            <span className="eg-onb-tile-sub">{mode === 'sub' ? p.subPlan : 'Pay-as-you-go key'}</span>
                          </span>
                          <span className="eg-onb-tile-check">
                            <Check size={12} strokeWidth={2.5} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {mode === 'key' ? (
                    <div className="eg-field" style={{ marginTop: 4 }}>
                      <span className="eg-field-label">{currentProvider.name} API key</span>
                      <input
                        className={`eg-input eg-input-mono ${keyValidationError ? 'is-invalid' : ''}`}
                        style={{ height: 40 }}
                        type="password"
                        placeholder="Paste your key"
                        value={apiKeyInput}
                        onChange={(e) => handleApiKeyChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleConnectApiKey();
                        }}
                      />
                      {keyValidationError ? (
                        <span className="eg-field-error" role="alert">
                          <AlertCircle size={13} strokeWidth={1.75} />
                          {keyValidationError}
                        </span>
                      ) : (
                        <div className="eg-onb-facts" style={{ marginTop: 4 }}>
                          <div>
                            <Shield size={14} strokeWidth={1.75} />
                            <span>
                              Most small tasks cost a few cents, and you can set a dollar cap before every run. Stored in your encrypted local vault.
                            </span>
                          </div>
                          {currentProvider.keyUrl && (
                            <div>
                              <ExternalLink size={14} strokeWidth={1.75} />
                              <span>
                                Need a key? Create one in{' '}
                                <a
                                  href={currentProvider.keyUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ color: 'var(--accent-text)', textDecoration: 'none' }}
                                >
                                  {currentProvider.keyLabel}
                                </a>
                                .
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="eg-onb-facts">
                        <div>
                          <Shield size={14} strokeWidth={1.75} />
                          <span>
                            Sign in on {currentProvider.name}'s site using your existing subscription — no extra API billing, and Ergo never sees your credentials.
                          </span>
                        </div>
                        {isCheckingAuth && (
                          <div style={{ color: 'var(--ink-subtle)' }}>
                            <Loader2 size={13} className="animate-spin" />
                            <span>Checking connection…</span>
                          </div>
                        )}
                        {authStatus?.isInstalled && authStatus.isAuthenticated && (
                          <div style={{ color: 'var(--success)' }}>
                            <Check size={14} strokeWidth={2} />
                            <span>
                              Connected to your {currentProvider.name} subscription
                              {authStatus.userEmail ? ` (${authStatus.userEmail})` : ''}.
                            </span>
                          </div>
                        )}
                        {loginError && (
                          <div style={{ color: 'var(--warning)' }}>
                            <AlertCircle size={14} strokeWidth={1.75} />
                            <span>{loginError}</span>
                          </div>
                        )}
                      </div>

                      {provider === 'gemini' && (isConnectingSubscription || geminiTerminalActive) && (
                        <>
                          {isConnectingSubscription && (
                            <div className="eg-onb-facts">
                              <div style={{ color: 'var(--ink-muted)' }}>
                                <Loader2 size={13} className="animate-spin" />
                                <span>Waiting for Gemini sign-in to complete…</span>
                              </div>
                            </div>
                          )}
                          <div className="eg-onb-disclosures">
                            <button
                              type="button"
                              className="eg-onb-disclose"
                              aria-expanded={showAdvancedCliConsole}
                              onClick={() => setShowAdvancedCliConsole((prev) => !prev)}
                            >
                              {showAdvancedCliConsole ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronRight size={14} strokeWidth={1.75} />}
                              Advanced: sign-in console
                            </button>
                            <div style={{ display: showAdvancedCliConsole ? 'block' : 'none', marginTop: 'var(--space-2)' }}>
                              <ResizableTerminalContainer
                                defaultHeight={220}
                                minHeight={150}
                                maxHeight={400}
                                storageKey="ergo_terminal_height_onboarding"
                                style={{
                                  border: '1px solid var(--line)',
                                  borderRadius: 'var(--radius-md)',
                                  overflow: 'hidden',
                                }}
                                headerLeft={
                                  <div className="eg-hstack" style={{ gap: 6, fontSize: 12, color: 'var(--ink-muted)' }}>
                                    <Terminal size={14} strokeWidth={1.75} />
                                    <span>Sign in · {currentProvider.cliName}</span>
                                  </div>
                                }
                              >
                                <AgentTerminal
                                  key={geminiTerminalSessionId}
                                  cmd={currentProvider.cli}
                                  args={currentProvider.loginArgs}
                                  cwd="~"
                                  sessionId={geminiTerminalSessionId}
                                  forceRestart={true}
                                  killOnUnmount={true}
                                  onExit={(code) => {
                                    if (code === 0) void checkStatus(currentProvider.cli);
                                  }}
                                />
                              </ResizableTerminalContainer>
                            </div>
                          </div>
                        </>
                      )}

                      {isConnectingSubscription && loginAuthUrl && (
                        <div className="eg-hstack" style={{ fontSize: 12, color: 'var(--ink-subtle)' }}>
                          <span>Sign-in window didn't open?</span>
                          <a
                            href={loginAuthUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: 'var(--accent-text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            Open sign-in window
                            <ExternalLink size={12} strokeWidth={1.75} />
                          </a>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}

            {/* ──────── STEP 3: Hardware-matched Local model ──────── */}
            {step === 2 && (
              <>
                <div className="eg-onb-eyebrow">Step 3 of 3 · Optional</div>
                <h1 className="eg-onb-title">
                  {chosenTier === 0 ? 'Skip local AI helper download' : 'Choose your local AI helper model'}
                </h1>
                <p className="eg-onb-lede">
                  Ergo matched your device specs to a local AI helper, for handling quick background tasks like file-searches or autocomplete. Main task work always stays on your AI account.
                </p>

                <div className="eg-onb-body">
                  {/* Detected hardware summary card */}
                  <div className="eg-onb-spec-card">
                    <div className="eg-onb-spec-head">
                      <div className="eg-hstack" style={{ gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--ink)' }}>
                        <Laptop size={14} strokeWidth={1.75} style={{ color: 'var(--ink-subtle)' }} />
                        <span>Your computer's specs</span>
                      </div>
                      <Badge tone={rawRecTier === 0 ? 'neutral' : 'accent'}>
                        {rawRecTier === 0 ? 'Recommended: Skip' : `Recommended: ${LOCAL_MODEL_TIERS[rawRecTier].shortLabel}`}
                      </Badge>
                    </div>
                    <span className="eg-onb-spec-mono">{specsSummaryText}</span>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{tierReasonText}</div>
                  </div>

                  {/* Tier override segmented control */}
                  {!isModelInstalled && !isModelBusy && bridgeStatus.isConnected && (
                    <div className="eg-field">
                      <span className="eg-field-label">Local helper size</span>
                      <div className="eg-seg" role="radiogroup" aria-label="Local helper model size" style={{ alignSelf: 'flex-start' }}>
                        {([0, 1, 2, 3] as const).map((tierId) => {
                          const spec = LOCAL_MODEL_TIERS[tierId];
                          const aboveGpuSpec = tierId === 3 && specs !== undefined && !canPowerGpu;
                          return (
                            <button
                              key={tierId}
                              type="button"
                              role="radio"
                              className="eg-seg-item"
                              aria-checked={chosenTier === tierId}
                              title={aboveGpuSpec ? 'Above recommended specs: Power tier works best with Apple Metal or a 8 GB+ Vulkan GPU' : spec.summary}
                              onClick={() => {
                                setSelectedTierChoice(tierId);
                                if (tierId !== 0) setForceOverrideLowEnd(true);
                              }}
                            >
                              {spec.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isAboveRecommended && !isModelInstalled && !isModelBusy && (
                    <Banner
                      tone="warning"
                      title="Above recommended specs for this device"
                      text={
                        chosenTier === 3 && specs !== undefined && !canPowerGpu
                          ? `Power (${chosenSpec.modelName}) is intended for Apple Metal or 8 GB+ Vulkan GPUs. Running it on this device may be noticeably slower and use significant RAM.`
                          : `${chosenSpec.shortLabel} (${chosenSpec.modelName}) is larger than the recommended ${rawRecTier === 0 ? 'Skip' : LOCAL_MODEL_TIERS[rawRecTier].shortLabel} tier for your computer's specs and may run slower or use more memory and disk space.`
                      }
                    />
                  )}

                  {chosenTier === 0 && !isModelInstalled && !isModelBusy ? (
                    <Banner
                      tone="neutral"
                      icon={Cpu}
                      title="Automatic skip on this device"
                      text={
                        rawRecTier === 0
                          ? `${tierReasonText} You can change this anytime in Settings → Local model.`
                          : 'Skipping keeps disk space free. Your connected AI account handles background checks instead.'
                      }
                      actions={
                        rawRecTier === 0 && bridgeStatus.isConnected && (specs?.freeDiskGb ?? 0) >= 3 ? (
                          <button
                            type="button"
                            className="eg-btn eg-btn-ghost eg-btn-sm"
                            onClick={() => {
                              setForceOverrideLowEnd(true);
                              setSelectedTierChoice(1);
                            }}
                          >
                            Use Light helper ({formatMB(LOCAL_MODEL_TIERS[1].sizeBytes, 0)}) anyway
                          </button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <>
                      {/* Live install/running status */}
                      <div className="eg-onb-status" style={{ alignItems: 'flex-start' }}>
                        <span className={`eg-onb-orb ${isModelInstalled ? 'is-ok' : isModelBusy ? 'is-searching' : ''}`}>
                          {isModelInstalled ? <Check size={22} strokeWidth={2.25} /> : <Cpu size={22} strokeWidth={1.75} />}
                        </span>
                        <div style={{ flex: 1 }}>
                          {isModelInstalled ? (
                            <>
                              <div className="eg-onb-status-title">
                                Installed · {localModel.status?.modelName || chosenSpec.modelName}
                              </div>
                              <div className="eg-onb-status-text">
                                Starts on demand and pauses automatically after 5 minutes idle.
                              </div>
                            </>
                          ) : isModelBusy ? (
                            <>
                              <div className="eg-onb-status-title">Downloading {chosenSpec.shortLabel}… {modelPct}%</div>
                              <div className="eg-onb-status-text">
                                {formatMB(modelBytesDone, 0)} of {formatMB(modelBytesTotal, 0)} · continues in the background
                              </div>
                              <div className="eg-onb-meter">
                                <i style={{ width: `${modelPct}%` }} />
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="eg-onb-status-title">
                                {chosenSpec.label} · {formatMB(chosenDownloadBytes, 0)}
                              </div>
                              <div className="eg-onb-status-text">
                                Model {formatMB(chosenSpec.sizeBytes, 0)} + {backendLabel} runner {formatMB(runtimeBytes, 0)} · pauses after 5 min idle
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Honest task split breakdown */}
                      <div className="eg-onb-split">
                        <div className="eg-onb-split-col">
                          <div className="eg-onb-split-title">Runs locally (free, private)</div>
                          <ul className="eg-onb-split-list">
                            {chosenSpec.localJobs.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="eg-onb-split-col">
                          <div className="eg-onb-split-title">Runs on your AI account</div>
                          <ul className="eg-onb-split-list">
                            {chosenSpec.cloudJobs.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="eg-onb-facts">
                    <div>
                      <HardDrive size={14} strokeWidth={1.75} />
                      <span>
                        Saved in <code>~/.ergo/local-model</code> · no admin rights needed · remove anytime in Settings
                      </span>
                    </div>
                    {ollamaModels.length > 0 && (
                      <div style={{ flexWrap: 'wrap', gap: 6 }}>
                        <Cpu size={14} strokeWidth={1.75} />
                        <span>Ollama detected for offline main tasks:</span>
                        {ollamaModels.slice(0, 3).map((m) => (
                          <Badge key={m.name} tone="accent">
                            {m.name} · {m.tierLabel}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="eg-onb-foot">
          {step > 0 ? (
            <button type="button" className="eg-btn eg-btn-ghost eg-btn-lg" id="back" onClick={() => navigateTo((step - 1) as 0 | 1)}>
              <ArrowLeft size={16} strokeWidth={1.75} />
              Back
            </button>
          ) : (
            <div style={{ visibility: 'hidden' }}>
              <button type="button" className="eg-btn eg-btn-ghost eg-btn-lg">
                <ArrowLeft size={16} strokeWidth={1.75} />
                Back
              </button>
            </div>
          )}

          <span className="eg-spacer" />

          {step === 1 ? (
            <button type="button" className="eg-btn eg-btn-ghost eg-btn-lg" id="skip" onClick={() => navigateTo(2)}>
              Skip
            </button>
          ) : step === 2 && chosenTier !== 0 && !isModelBusy && !isModelInstalled ? (
            <button
              type="button"
              className="eg-btn eg-btn-ghost eg-btn-lg"
              id="skip"
              title={tinyCloudModelLabel ? `Use ${tinyCloudModelLabel} instead` : undefined}
              onClick={handleUseCloudModel}
            >
              Skip
            </button>
          ) : null}

          {step === 0 && (
            <>
              {!isBridgeOk && (
                <button type="button" className="eg-btn eg-btn-secondary eg-btn-lg" onClick={handleFinish}>
                  Continue in browser preview
                </button>
              )}
              <button
                type="button"
                className="eg-btn eg-btn-primary eg-btn-lg"
                id="next"
                disabled={!isBridgeOk}
                onClick={() => navigateTo(1)}
              >
                Continue
                <ArrowRight size={16} strokeWidth={1.75} />
              </button>
            </>
          )}

          {step === 1 && (
            <button
              type="button"
              className="eg-btn eg-btn-primary eg-btn-lg"
              id="next"
              disabled={mode === 'key' ? isValidatingKey || !apiKeyInput.trim() : isConnectingSubscription}
              onClick={mode === 'key' ? () => void handleConnectApiKey() : () => void handleConnectSubscription()}
            >
              {mode === 'key' ? (
                <>
                  {isValidatingKey && <Loader2 size={14} strokeWidth={2} className="animate-spin" />}
                  {isValidatingKey ? 'Checking key…' : 'Save key'}
                  <ArrowRight size={16} strokeWidth={1.75} />
                </>
              ) : provider === 'other' ? (
                <>
                  Set up later
                  <ArrowRight size={16} strokeWidth={1.75} />
                </>
              ) : isConnectingSubscription ? (
                <>
                  <Loader2 size={14} strokeWidth={2} className="animate-spin" />
                  Connecting {currentProvider.name}…
                </>
              ) : authStatus?.isInstalled && authStatus.isAuthenticated ? (
                <>
                  Continue
                  <ArrowRight size={16} strokeWidth={1.75} />
                </>
              ) : (
                <>
                  Connect {currentProvider.name}
                  <ArrowUpRight size={16} strokeWidth={1.75} />
                </>
              )}
            </button>
          )}

          {step === 2 && (
            <button
              type="button"
              className="eg-btn eg-btn-primary eg-btn-lg"
              id="next"
              onClick={() => {
                if (chosenTier === 0) {
                  handleUseCloudModel();
                } else if (!isModelInstalled && !isModelBusy) {
                  void localModel.install(chosenTier as 1 | 2 | 3);
                } else {
                  handleFinish();
                }
              }}
            >
              {chosenTier !== 0 && !isModelInstalled && !isModelBusy ? (
                <>
                  Download {chosenSpec.shortLabel}
                  <Download size={16} strokeWidth={1.75} />
                </>
              ) : (
                <>
                  {chosenTier === 0 ? 'Continue without local model' : 'Open the workspace'}
                  <ArrowRight size={16} strokeWidth={1.75} />
                </>
              )}
            </button>
          )}
        </div>
      </main>

      <footer className="eg-onb-note">
        Everything stays on this computer, in <code>~/.ergo</code>. You can change any of this later in Settings.
      </footer>
    </div>
  );
};
