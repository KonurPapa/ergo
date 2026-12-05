import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  commandTouchesBlockedSecretPath,
  ensureSecretsVaultInitialized,
  isBlockedSecretPath,
  readSecretsVault,
  redactSecrets,
  secretsFilePath,
  updateSecretsVault,
  writeSecretsVault,
} from '../bridge/secretsVault.ts';
import { initBridgeSessionToken, validateBridgeToken } from '../bridge/plugins.ts';

// Construct synthetic test tokens dynamically so secret scanners (e.g. GitHub
// push protection) do not flag this test file for containing real credentials.
const tok = (...parts: string[]) => parts.join('');

test('secretsVault encrypts secrets at rest and round-trips payload', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-vault-'));
  try {
    const fakeAnthropicKey = tok('sk-ant-', 'supersecret-1234567890');
    const fakeGithubToken = tok('ghp_', 'abcdefghijklmnopqrstuvwxyz123456');

    await ensureSecretsVaultInitialized(tmpDir);
    const { scheme } = await writeSecretsVault(tmpDir, {
      userApiKeys: [{ id: 'k1', provider: 'anthropic', apiKey: fakeAnthropicKey }],
      mcpSecrets: { 'mcp-github': { token: fakeGithubToken } },
    });
    assert.ok(scheme === 'keychain-aes-256-gcm' || scheme === 'machine-aes-256-gcm' || scheme === 'safeStorage');

    const rawOnDisk = await fs.readFile(secretsFilePath(tmpDir), 'utf8');
    assert.equal(rawOnDisk.includes(fakeAnthropicKey.slice(0, 18)), false, 'API key must not appear in plaintext on disk');
    assert.equal(rawOnDisk.includes(fakeGithubToken.slice(0, 30)), false, 'MCP token must not appear in plaintext on disk');

    const envelope = JSON.parse(rawOnDisk);
    assert.equal(envelope.version, 2);
    assert.equal(envelope.encrypted, true);

    const { payload } = await readSecretsVault(tmpDir);
    assert.equal(payload.userApiKeys[0].apiKey, fakeAnthropicKey);
    assert.equal(payload.mcpSecrets['mcp-github'].token, fakeGithubToken);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('secretsVault auto-migrates legacy plaintext v1 secrets.json to encrypted v2', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-vault-mig-'));
  try {
    const legacyKey = tok('sk-proj-', 'legacykey1234567890123456');
    const slackToken = tok('xoxb-', '123456-789012-abcdef');

    const file = secretsFilePath(tmpDir);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      file,
      JSON.stringify({
        version: 1,
        updatedAt: '2026-01-01T00:00:00.000Z',
        userApiKeys: [{ id: 'legacy', apiKey: legacyKey }],
        mcpSecrets: {},
      }),
      'utf8'
    );

    const { payload } = await readSecretsVault(tmpDir);
    assert.equal(payload.userApiKeys[0].apiKey, legacyKey);

    const migratedOnDisk = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(migratedOnDisk.version, 2);
    assert.equal(migratedOnDisk.encrypted, true);

    await updateSecretsVault(tmpDir, (cur) => {
      cur.mcpSecrets['mcp-slack'] = { token: slackToken };
      return cur;
    });
    const updated = await readSecretsVault(tmpDir);
    assert.equal(updated.payload.mcpSecrets['mcp-slack'].token, slackToken);
    assert.equal(updated.payload.userApiKeys[0].apiKey, legacyKey);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('isBlockedSecretPath blocks credential paths while allowing normal files & env templates', () => {
  assert.equal(isBlockedSecretPath('config/secrets.json'), true);
  assert.equal(isBlockedSecretPath('/home/user/.ergo/config/secrets.json'), true);
  assert.equal(isBlockedSecretPath('.vault-key'), true);
  assert.equal(isBlockedSecretPath('.env'), true);
  assert.equal(isBlockedSecretPath('apps/web/.env.local'), true);
  assert.equal(isBlockedSecretPath('certs/server.pem'), true);
  assert.equal(isBlockedSecretPath('keys/private.key'), true);
  assert.equal(isBlockedSecretPath('/home/user/.ssh/id_rsa'), true);

  assert.equal(isBlockedSecretPath('.env.example'), false);
  assert.equal(isBlockedSecretPath('.env.template'), false);
  assert.equal(isBlockedSecretPath('src/App.tsx'), false);
  assert.equal(isBlockedSecretPath('docs/secrets-guide.md'), false);
});

test('redactSecrets masks provider keys, MCP tokens, and PEM blocks', () => {
  const anthropicKey = tok('sk-ant-api03-', '1234567890abcdef12345');
  const githubToken = tok('ghp_', '1234567890abcdefghij1234567890ab');
  const slackToken = tok('xoxb-', '111111111111-', '222222222222-', 'aaaaaaaaaaaaaaaa');
  const notionToken = tok('ntn_', '1234567890abcdefghij1234567890');
  const googleKey = tok('AIza', 'SyDummyGoogleApiKey1234567890123456');
  const pemBlock = tok(
    '-----BEGIN ',
    'RSA PRIVATE KEY-----\n',
    'MIIEowIBAAKCAQEA\n',
    '-----END ',
    'RSA PRIVATE KEY-----'
  );

  const sample = [
    `ANTHROPIC=${anthropicKey}`,
    `GITHUB=${githubToken}`,
    `SLACK=${slackToken}`,
    `NOTION=${notionToken}`,
    `GOOGLE=${googleKey}`,
    pemBlock,
  ].join('\n');
  const redacted = redactSecrets(sample);
  assert.equal(redacted.includes(anthropicKey.slice(0, 12)), false);
  assert.equal(redacted.includes(githubToken.slice(0, 10)), false);
  assert.equal(redacted.includes(slackToken.slice(0, 11)), false);
  assert.equal(redacted.includes(notionToken.slice(0, 10)), false);
  assert.equal(redacted.includes(googleKey.slice(0, 11)), false);
  assert.equal(redacted.includes('MIIEowIBAAKCAQEA'), false);
  assert.ok(redacted.includes('[REDACTED_ANTHROPIC_KEY]'));
  assert.ok(redacted.includes('[REDACTED_PRIVATE_KEY]'));
});

test('isBlockedSecretPath blocks .bridge-token and commandTouchesBlockedSecretPath catches secret shell reads', () => {
  assert.equal(isBlockedSecretPath('.bridge-token'), true);
  assert.equal(isBlockedSecretPath('/home/user/.ergo/config/.bridge-token'), true);

  assert.equal(commandTouchesBlockedSecretPath('cat .env'), true);
  assert.equal(commandTouchesBlockedSecretPath('grep API_KEY config/secrets.json'), true);
  assert.equal(commandTouchesBlockedSecretPath('printenv'), true);
  assert.equal(commandTouchesBlockedSecretPath('head -n 5 ~/.ssh/id_rsa'), true);

  assert.equal(commandTouchesBlockedSecretPath('cat README.md'), false);
  assert.equal(commandTouchesBlockedSecretPath('cat .env.example'), false);
  assert.equal(commandTouchesBlockedSecretPath('npm test'), false);
});

test('validateBridgeToken validates Bearer headers and query tokens with constant-time match', () => {
  const token = initBridgeSessionToken('unit-test-bridge-token-123456');
  assert.equal(token, 'unit-test-bridge-token-123456');

  assert.equal(
    validateBridgeToken({ url: '/api/secrets', headers: { authorization: `Bearer ${token}` } } as any),
    true
  );
  assert.equal(
    validateBridgeToken({ url: `/api/pty?token=${encodeURIComponent(token)}`, headers: {} } as any),
    true
  );
  assert.equal(validateBridgeToken({ url: '/api/secrets', headers: {} } as any), false);
  assert.equal(
    validateBridgeToken({ url: '/api/secrets', headers: { authorization: 'Bearer wrong-token' } } as any),
    false
  );
});
