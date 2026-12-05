import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchScheduleAlert, isValidAlertWebhookUrl, type BridgeScheduledJob, type ScheduleHistoryEntry } from '../bridge/scheduler.ts';

function mkJob(overrides: Partial<BridgeScheduledJob> = {}): BridgeScheduledJob {
  return {
    id: 'sched-1',
    taskId: 't-1',
    taskTitle: 'Nightly health check',
    scheduledTime: '2026-12-04T09:00:00.000Z',
    status: 'completed',
    createdAt: '2026-12-04T08:00:00.000Z',
    alertOn: 'failure',
    alertWebhookUrl: 'https://hooks.example.com/ergo',
    alertSlackChannel: '#ops-alerts',
    ...overrides,
  };
}

function mkEntry(status: ScheduleHistoryEntry['status']): ScheduleHistoryEntry {
  return {
    id: 'hist-1',
    jobId: 'sched-1',
    taskId: 't-1',
    taskTitle: 'Nightly health check',
    status,
    scheduledTime: '2026-12-04T09:00:00.000Z',
    recordedAt: '2026-12-04T09:01:00.000Z',
    note: status === 'failed' ? 'Exit code 1' : 'OK',
  };
}

test('isValidAlertWebhookUrl permits https and localhost http only', () => {
  assert.equal(isValidAlertWebhookUrl('https://hooks.slack.com/services/T/B/X'), true);
  assert.equal(isValidAlertWebhookUrl('http://127.0.0.1:9000/hook'), true);
  assert.equal(isValidAlertWebhookUrl('http://evil.example.com/hook'), false);
  assert.equal(isValidAlertWebhookUrl('file:///etc/passwd'), false);
});

test('dispatchScheduleAlert respects alertOn, airGapEnabled, Slack, and webhook', async () => {
  const calls: Array<{ url: string; body: any }> = [];
  const fakeFetch: typeof fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body || '{}')) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as any;

  // Completed job with alertOn=failure does not send
  const skipped = await dispatchScheduleAlert({
    job: mkJob({ alertOn: 'failure' }),
    entry: mkEntry('completed'),
    slackToken: 'xoxb-123',
    fetchImpl: fakeFetch,
  });
  assert.equal(skipped.sent, false);
  assert.equal(calls.length, 0);

  // Air-Gap blocks outbound alerts
  const blocked = await dispatchScheduleAlert({
    job: mkJob({ alertOn: 'failure' }),
    entry: mkEntry('failed'),
    airGapEnabled: true,
    slackToken: 'xoxb-123',
    fetchImpl: fakeFetch,
  });
  assert.equal(blocked.sent, false);
  assert.equal(blocked.reason, 'air-gap');
  assert.equal(calls.length, 0);

  // Failed job sends both Slack & Webhook
  const sent = await dispatchScheduleAlert({
    job: mkJob({ alertOn: 'failure' }),
    entry: mkEntry('failed'),
    airGapEnabled: false,
    slackToken: 'xoxb-123',
    fetchImpl: fakeFetch,
  });
  assert.equal(sent.sent, true);
  assert.deepEqual(sent.channels, ['slack', 'webhook']);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://slack.com/api/chat.postMessage');
  assert.equal(calls[0].body.channel, '#ops-alerts');
  assert.equal(calls[1].url, 'https://hooks.example.com/ergo');
  assert.equal(calls[1].body.status, 'failed');
});
