import type { AIProviderConfig, EffortLevel, TaskItem } from '../../types';
import { isLocalProvider } from '../airGap';
import { heuristicRunShape } from '../localModel/decisions';
import { findModelPrice, resolveAliasModelId } from '../modelCatalog/pricing';
import { PRICE_SNAPSHOT } from '../modelCatalog/priceSnapshot';
import type { ModelCatalog } from '../modelCatalog/types';
import { blendedPrice } from './autoRouter';
import { resolveModelForRole, runningTaskUsage, type PipelineContext } from './contracts';

export interface CostEstimate {
  minUsd: number;
  maxUsd: number;
  mode: 'direct' | 'fanout';
  modelLabel: string;
  isSubscription: boolean;
  isLocal: boolean;
}

const EFFORT_MULTIPLIER: Record<EffortLevel, number> = {
  low: 0.75,
  medium: 1.0,
  high: 1.35,
  xhigh: 1.65,
  max: 2.0,
};

export function estimateTaskCost(
  task: Pick<TaskItem, 'title'> & { subtasks?: Array<{ text: string }> },
  aiConfig: AIProviderConfig | undefined,
  catalog: ModelCatalog = PRICE_SNAPSHOT,
  effort: EffortLevel = 'medium'
): CostEstimate {
  const shape = heuristicRunShape(task);
  const mode: 'direct' | 'fanout' = shape.single && !shape.needsVerifier ? 'direct' : 'fanout';

  const provider = aiConfig?.provider || 'none';
  const isSubscription =
    provider === 'cli_subscription' ||
    aiConfig?.authMode === 'cli_subscription' ||
    aiConfig?.apiKey === 'cli_subscription_active';
  const isLocal = isLocalProvider(provider, aiConfig?.baseUrl);

  const rawModel = aiConfig ? resolveModelForRole(aiConfig, 'manager') : '';
  const resolvedId = resolveAliasModelId(catalog.models, rawModel) || rawModel;
  const modelEntry = findModelPrice(catalog.models, resolvedId);
  const modelLabel = modelEntry?.id || resolvedId || (isSubscription ? 'CLI Subscription' : 'Default model');

  if (isLocal || provider === 'none' || provider === 'mock') {
    return { minUsd: 0, maxUsd: 0, mode, modelLabel, isSubscription, isLocal: true };
  }

  // Fallback blended rate (~$3/1M blended) if model isn't in the price snapshot
  const perM = modelEntry ? blendedPrice(modelEntry) : 3.0;
  const mult = EFFORT_MULTIPLIER[effort] ?? 1.0;
  const subtaskFactor = 1 + Math.min(8, task.subtasks?.length || 0) * 0.12;

  const baseMinTokens = mode === 'direct' ? 10_000 : 45_000;
  const baseMaxTokens = mode === 'direct' ? 32_000 : 140_000;

  const minUsd = (baseMinTokens / 1_000_000) * perM * mult * subtaskFactor;
  const maxUsd = (baseMaxTokens / 1_000_000) * perM * mult * subtaskFactor;

  return {
    minUsd: Math.round(minUsd * 1000) / 1000,
    maxUsd: Math.round(maxUsd * 1000) / 1000,
    mode,
    modelLabel,
    isSubscription,
    isLocal: false,
  };
}

export function estimateBatchCost(
  tasks: Array<Pick<TaskItem, 'title'> & { subtasks?: Array<{ text: string }> }>,
  aiConfig: AIProviderConfig | undefined,
  catalog: ModelCatalog = PRICE_SNAPSHOT,
  effort: EffortLevel = 'medium'
): { minUsd: number; maxUsd: number; taskCount: number; isSubscription: boolean; isLocal: boolean; modelLabel: string } {
  let minUsd = 0;
  let maxUsd = 0;
  let sample: CostEstimate | null = null;
  for (const t of tasks) {
    const est = estimateTaskCost(t, aiConfig, catalog, effort);
    if (!sample) sample = est;
    minUsd += est.minUsd;
    maxUsd += est.maxUsd;
  }
  return {
    minUsd: Math.round(minUsd * 1000) / 1000,
    maxUsd: Math.round(maxUsd * 1000) / 1000,
    taskCount: tasks.length,
    isSubscription: sample?.isSubscription ?? false,
    isLocal: sample?.isLocal ?? false,
    modelLabel: sample?.modelLabel ?? 'Default model',
  };
}

export function formatCostRange(est: Pick<CostEstimate, 'minUsd' | 'maxUsd' | 'isSubscription' | 'isLocal'>): string {
  if (est.isLocal) return '$0.00 (local model)';
  const fmt = (n: number) => (n < 0.01 ? `<$0.01` : n < 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(2)}`);
  const range = `${fmt(est.minUsd)}–${fmt(est.maxUsd)}`;
  return est.isSubscription ? `~${range} API value (covered by subscription)` : `~${range} est.`;
}

/**
 * Shared single-flight spend-cap checker used by both primary runs (`index.ts`) and follow-ups (`continuation.ts`).
 * Accounts for `baseUsage.costUsd` via `runningTaskUsage(ctx)`.
 */
export function createSpendCapChecker(ctx: PipelineContext): () => Promise<boolean> {
  let pendingCapCheck: Promise<boolean> | null = null;
  return async (): Promise<boolean> => {
    const cap = ctx.activeCostCapUsd;
    if (!cap || cap <= 0) return true;
    const spent = runningTaskUsage(ctx).costUsd ?? 0;
    if (spent < cap) return true;
    if (pendingCapCheck) return pendingCapCheck;
    pendingCapCheck = (async () => {
      try {
        ctx.emit({
          id: `step-spend-cap-${Date.now().toString(36)}`,
          stage: 'human_input',
          title: `Spend cap reached ($${spent.toFixed(3)} / $${cap.toFixed(2)})`,
          detail: 'Waiting for your decision to raise the spend cap or stop the run.',
          status: 'warning',
        });
        if (!ctx.onRequestHumanInput) return false;
        const answer = await ctx.onRequestHumanInput({
          id: `cap-${Date.now()}`,
          taskId: ctx.task.id,
          question: `This run has reached its $${cap.toFixed(2)} spend cap ($${spent.toFixed(3)} spent). Raise the cap to continue, or stop now?`,
          options: ['Add $1.00 to cap', 'Add $5.00 to cap', 'Stop run'],
        });
        if (/\$1/i.test(answer)) {
          ctx.activeCostCapUsd = cap + 1;
          return true;
        }
        if (/\$5/i.test(answer)) {
          ctx.activeCostCapUsd = cap + 5;
          return true;
        }
        const custom = Number(answer.replace(/[^0-9.]/g, ''));
        if (Number.isFinite(custom) && custom > 0 && !/stop/i.test(answer)) {
          ctx.activeCostCapUsd = cap + custom;
          return true;
        }
        return false;
      } finally {
        pendingCapCheck = null;
      }
    })();
    return pendingCapCheck;
  };
}
