/**
 * External OAuth (PKCE 2.0 + Verified Token) and built-in REST/GraphQL MCP preset handlers
 * (Linear, Jira, Figma, Google Sheets, Slack, Notion) executed inside Ergo Bridge.
 */
import { createHash, randomBytes } from 'node:crypto';

export interface ProviderCredential {
  token: string;
  username?: string;
  name?: string;
  avatarUrl?: string;
  email?: string;
  endpoint?: string;
  authType?: string;
}

interface PkceProviderSpec {
  authUrl: string;
  tokenUrl: string;
  defaultScopes: string;
}

const PKCE_PROVIDERS: Record<string, PkceProviderSpec> = {
  'mcp-gcal': {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    defaultScopes: 'openid email profile https://www.googleapis.com/auth/calendar',
  },
  'mcp-gsheets': {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    defaultScopes: 'openid email profile https://www.googleapis.com/auth/spreadsheets',
  },
  'mcp-linear': {
    authUrl: 'https://linear.app/oauth/authorize',
    tokenUrl: 'https://api.linear.app/oauth/token',
    defaultScopes: 'read,write',
  },
  'mcp-figma': {
    authUrl: 'https://www.figma.com/oauth',
    tokenUrl: 'https://api.figma.com/v1/oauth/token',
    defaultScopes: 'file_read,file_comments:write',
  },
  'mcp-jira': {
    authUrl: 'https://auth.atlassian.com/authorize',
    tokenUrl: 'https://auth.atlassian.com/oauth/token',
    defaultScopes: 'read:jira-work write:jira-work offline_access',
  },
};

export interface PkceSession {
  state: string;
  serverId: string;
  clientId: string;
  clientSecret?: string;
  codeVerifier: string;
  redirectUri: string;
  endpoint?: string;
  status: 'pending' | 'connected' | 'error';
  token?: string;
  user?: { username: string; name?: string; avatarUrl?: string; email?: string };
  error?: string;
  expiresAt: number;
}

const pkceSessions = new Map<string, PkceSession>();

function prunePkceSessions(now = Date.now()) {
  for (const [k, s] of pkceSessions) {
    if (s.expiresAt <= now) pkceSessions.delete(k);
  }
}

export function startPkceOAuthSession(opts: {
  serverId: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  scopes?: string;
  endpoint?: string;
}): { state: string; authUrl: string } {
  prunePkceSessions();
  const spec = PKCE_PROVIDERS[opts.serverId];
  if (!spec) {
    throw new Error(`PKCE OAuth is not configured for ${opts.serverId}. Use Verified Token authentication instead.`);
  }
  const clientId = (opts.clientId || '').trim();
  if (!clientId) {
    throw new Error('OAuth Client ID is required to start PKCE authentication.');
  }

  const state = randomBytes(18).toString('base64url');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

  const url = new URL(spec.authUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', opts.redirectUri);
  url.searchParams.set('scope', (opts.scopes || spec.defaultScopes).trim());
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (opts.serverId === 'mcp-gcal' || opts.serverId === 'mcp-gsheets') {
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
  }

  pkceSessions.set(state, {
    state,
    serverId: opts.serverId,
    clientId,
    clientSecret: opts.clientSecret?.trim() || undefined,
    codeVerifier,
    redirectUri: opts.redirectUri,
    endpoint: opts.endpoint?.trim() || undefined,
    status: 'pending',
    expiresAt: Date.now() + 10 * 60_000,
  });

  return { state, authUrl: url.toString() };
}

export function getPkceSession(state: string): PkceSession | undefined {
  prunePkceSessions();
  return pkceSessions.get(state);
}

export async function completePkceCallback(state: string, code?: string, oauthError?: string): Promise<PkceSession | null> {
  const session = getPkceSession(state);
  if (!session) return null;

  if (oauthError || !code) {
    session.status = 'error';
    session.error = oauthError || 'Authorization code missing from OAuth callback.';
    return session;
  }

  const spec = PKCE_PROVIDERS[session.serverId];
  if (!spec) {
    session.status = 'error';
    session.error = `Unsupported PKCE provider ${session.serverId}`;
    return session;
  }

  try {
    const form = new URLSearchParams();
    form.set('grant_type', 'authorization_code');
    form.set('client_id', session.clientId);
    if (session.clientSecret) form.set('client_secret', session.clientSecret);
    form.set('code', code);
    form.set('redirect_uri', session.redirectUri);
    form.set('code_verifier', session.codeVerifier);

    const tokenRes = await fetch(spec.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      signal: AbortSignal.timeout(12_000),
    });
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
      session.status = 'error';
      session.error = tokenJson?.error_description || tokenJson?.error || `Token exchange failed (${tokenRes.status}).`;
      return session;
    }

    const accessToken = String(tokenJson.access_token);
    session.token = accessToken;
    session.user = await verifyExternalProviderToken(session.serverId, accessToken, {
      endpoint: session.endpoint,
    }).catch(() => ({ username: `${session.serverId} User` }));
    session.status = 'connected';
    return session;
  } catch (err: any) {
    session.status = 'error';
    session.error = err?.message || 'OAuth token exchange failed.';
    return session;
  }
}

export async function verifyExternalProviderToken(
  serverId: string,
  rawToken: string,
  opts: { email?: string; endpoint?: string } = {}
): Promise<{ username: string; name?: string; avatarUrl?: string; email?: string }> {
  const token = (rawToken || '').trim();
  if (!token) {
    throw new Error('A valid API or OAuth token is required.');
  }

  if (serverId === 'mcp-slack') {
    const r = await fetch('https://slack.com/api/auth.test', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) throw new Error(j?.error ? `Slack verification failed: ${j.error}` : `Slack API returned HTTP ${r.status}`);
    return { username: `${j.user || 'bot'} (${j.team || 'Slack'})`, name: j.team };
  }

  if (serverId === 'mcp-notion') {
    const r = await fetch('https://api.notion.com/v1/users/me', {
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.id) throw new Error(j?.message || `Notion token verification failed (${r.status})`);
    return { username: j.name || 'Notion Workspace', avatarUrl: j.avatar_url };
  }

  if (serverId === 'mcp-linear') {
    const authHeader = token.startsWith('lin_api_') ? token : `Bearer ${token}`;
    const r = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ viewer { id name email } }' }),
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    const viewer = j?.data?.viewer;
    if (!r.ok || !viewer?.id) throw new Error(j?.errors?.[0]?.message || `Linear verification failed (${r.status})`);
    return { username: viewer.name || viewer.email || 'Linear User', email: viewer.email };
  }

  if (serverId === 'mcp-figma') {
    const headers: Record<string, string> = token.startsWith('figd_') ? { 'X-Figma-Token': token } : { Authorization: `Bearer ${token}` };
    const r = await fetch('https://api.figma.com/v1/me', {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.id) throw new Error(j?.err || `Figma verification failed (${r.status})`);
    return { username: j.handle || j.email || 'Figma User', email: j.email, avatarUrl: j.img_url };
  }

  if (serverId === 'mcp-jira') {
    const base = (opts.endpoint || '').trim().replace(/\/+$/, '');
    if (!base || !/^https?:\/\//i.test(base)) {
      throw new Error('Jira base URL is required (e.g. https://your-org.atlassian.net).');
    }
    const email = (opts.email || '').trim();
    const authHeader = email
      ? `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`
      : `Bearer ${token}`;
    const r = await fetch(`${base}/rest/api/3/myself`, {
      headers: { Authorization: authHeader, Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.accountId) throw new Error(j?.errorMessages?.[0] || `Jira verification failed (${r.status})`);
    return { username: j.displayName || j.emailAddress || 'Jira User', email: j.emailAddress, avatarUrl: j.avatarUrls?.['48x48'] };
  }

  if (serverId === 'mcp-gcal' || serverId === 'mcp-gsheets') {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.sub) {
      throw new Error(j?.error_description || j?.error?.message || `Google OAuth token verification failed (${r.status}).`);
    }
    return { username: j.name || j.email || 'Google User', email: j.email, avatarUrl: j.picture };
  }

  return { username: opts.email || 'Connected User', email: opts.email };
}

export function getBuiltinExternalTools(serverId: string) {
  if (serverId === 'mcp-linear') {
    return [
      { id: 'linear_list_issues', name: 'list_issues', description: 'List recent Linear issues with optional filter', autoApprove: true, serverId: 'mcp-linear' },
      { id: 'linear_get_issue', name: 'get_issue', description: 'Get full Linear issue details by id or identifier', autoApprove: true, serverId: 'mcp-linear' },
      { id: 'linear_create_issue', name: 'create_issue', description: 'Create a Linear issue (teamId, title, description)', autoApprove: false, serverId: 'mcp-linear' },
      { id: 'linear_update_state', name: 'update_issue_state', description: 'Update Linear issue stateId (id, stateId)', autoApprove: false, serverId: 'mcp-linear' },
    ];
  }
  if (serverId === 'mcp-jira') {
    return [
      { id: 'jira_search_issues', name: 'search_issues', description: 'Search Jira issues via JQL query string', autoApprove: true, serverId: 'mcp-jira' },
      { id: 'jira_get_issue', name: 'get_issue', description: 'Fetch a Jira issue by key (e.g. ENG-123)', autoApprove: true, serverId: 'mcp-jira' },
      { id: 'jira_create_issue', name: 'create_issue', description: 'Create a Jira issue (projectKey, summary, description)', autoApprove: false, serverId: 'mcp-jira' },
      { id: 'jira_add_comment', name: 'add_comment', description: 'Post a comment to a Jira issue (issueKey, body)', autoApprove: false, serverId: 'mcp-jira' },
    ];
  }
  if (serverId === 'mcp-figma') {
    return [
      { id: 'figma_get_file', name: 'get_file', description: 'Get Figma file metadata & document tree by fileKey', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_file_nodes', name: 'get_file_nodes', description: 'Get specific Figma node subtrees by fileKey and ids', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_comments', name: 'get_comments', description: 'List design comments on a Figma fileKey', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_images', name: 'get_images', description: 'Render SVG/PNG export URLs for Figma node ids', autoApprove: true, serverId: 'mcp-figma' },
    ];
  }
  if (serverId === 'mcp-gsheets') {
    return [
      { id: 'gsheets_get_spreadsheet', name: 'get_spreadsheet', description: 'Get Google Sheet properties & tab titles (spreadsheetId)', autoApprove: true, serverId: 'mcp-gsheets' },
      { id: 'gsheets_read_range', name: 'read_range', description: 'Read Google Sheet values (spreadsheetId, range)', autoApprove: true, serverId: 'mcp-gsheets' },
      { id: 'gsheets_append_rows', name: 'append_rows', description: 'Append 2D values array to a Google Sheet (spreadsheetId, range, values)', autoApprove: false, serverId: 'mcp-gsheets' },
    ];
  }
  return null;
}

export async function executeBuiltinExternalTool(
  serverId: string,
  toolName: string,
  args: Record<string, any>,
  cred: ProviderCredential
): Promise<any> {
  const token = (cred.token || '').trim();
  if (!token) throw new Error(`${serverId} is not authenticated. Connect it in Connections first.`);

  if (serverId === 'mcp-linear') {
    const authHeader = token.startsWith('lin_api_') ? token : `Bearer ${token}`;
    const gql = async (query: string, variables: Record<string, any> = {}) => {
      const r = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(12_000),
      });
      const j: any = await r.json();
      if (!r.ok || j?.errors?.length) throw new Error(j?.errors?.[0]?.message || `Linear API error (${r.status})`);
      return j.data;
    };
    if (toolName === 'list_issues') {
      const first = Math.min(50, Math.max(1, Number(args.limit) || 20));
      return gql(`query($first: Int!) { issues(first: $first) { nodes { id identifier title state { name } priority url } } }`, { first });
    }
    if (toolName === 'get_issue') {
      const id = String(args.id || args.issueId || '');
      if (!id) throw new Error('get_issue requires "id"');
      return gql(`query($id: String!) { issue(id: $id) { id identifier title description state { name } assignee { name } url } }`, { id });
    }
    if (toolName === 'create_issue') {
      return gql(
        `mutation($teamId: String!, $title: String!, $description: String) { issueCreate(input: { teamId: $teamId, title: $title, description: $description }) { success issue { id identifier title url } } }`,
        { teamId: String(args.teamId || ''), title: String(args.title || ''), description: args.description ? String(args.description) : undefined }
      );
    }
    if (toolName === 'update_issue_state') {
      return gql(
        `mutation($id: String!, $stateId: String!) { issueUpdate(id: $id, input: { stateId: $stateId }) { success issue { id identifier state { name } } } }`,
        { id: String(args.id || ''), stateId: String(args.stateId || '') }
      );
    }
    throw new Error(`Unknown Linear tool: ${toolName}`);
  }

  if (serverId === 'mcp-jira') {
    const base = (cred.endpoint || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('Jira base URL missing from connection settings.');
    const auth = cred.email ? `Basic ${Buffer.from(`${cred.email}:${token}`).toString('base64')}` : `Bearer ${token}`;
    const jiraReq = async (p: string, init?: RequestInit) => {
      const r = await fetch(`${base}${p}`, {
        ...init,
        headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers || {}) },
        signal: AbortSignal.timeout(12_000),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.errorMessages?.[0] || `Jira API error (${r.status})`);
      return j;
    };
    if (toolName === 'search_issues') {
      const jql = encodeURIComponent(String(args.jql || 'ORDER BY updated DESC'));
      return jiraReq(`/rest/api/3/search/jql?jql=${jql}&maxResults=${Math.min(50, Number(args.maxResults) || 20)}`);
    }
    if (toolName === 'get_issue') {
      const key = encodeURIComponent(String(args.issueKey || args.key || ''));
      if (!key) throw new Error('get_issue requires "issueKey"');
      return jiraReq(`/rest/api/3/issue/${key}`);
    }
    if (toolName === 'create_issue') {
      return jiraReq('/rest/api/3/issue', {
        method: 'POST',
        body: JSON.stringify({
          fields: {
            project: { key: String(args.projectKey || '') },
            summary: String(args.summary || ''),
            issuetype: { name: String(args.issueType || 'Task') },
            ...(args.description ? { description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(args.description) }] }] } } : {}),
          },
        }),
      });
    }
    if (toolName === 'add_comment') {
      const key = encodeURIComponent(String(args.issueKey || ''));
      return jiraReq(`/rest/api/3/issue/${key}/comment`, {
        method: 'POST',
        body: JSON.stringify({
          body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(args.body || '') }] }] },
        }),
      });
    }
    throw new Error(`Unknown Jira tool: ${toolName}`);
  }

  if (serverId === 'mcp-figma') {
    const headers: Record<string, string> = token.startsWith('figd_') ? { 'X-Figma-Token': token } : { Authorization: `Bearer ${token}` };
    const figReq = async (p: string) => {
      const r = await fetch(`https://api.figma.com/v1${p}`, { headers, signal: AbortSignal.timeout(12_000) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.err || `Figma API error (${r.status})`);
      return j;
    };
    const fileKey = encodeURIComponent(String(args.fileKey || ''));
    if (!fileKey) throw new Error(`${toolName} requires "fileKey"`);
    if (toolName === 'get_file') return figReq(`/files/${fileKey}?depth=${Math.min(4, Number(args.depth) || 2)}`);
    if (toolName === 'get_file_nodes') return figReq(`/files/${fileKey}/nodes?ids=${encodeURIComponent(String(args.ids || ''))}`);
    if (toolName === 'get_comments') return figReq(`/files/${fileKey}/comments`);
    if (toolName === 'get_images') {
      const fmt = encodeURIComponent(String(args.format || 'png'));
      return figReq(`/images/${fileKey}?ids=${encodeURIComponent(String(args.ids || ''))}&format=${fmt}`);
    }
    throw new Error(`Unknown Figma tool: ${toolName}`);
  }

  if (serverId === 'mcp-gsheets') {
    const sid = encodeURIComponent(String(args.spreadsheetId || ''));
    if (!sid) throw new Error(`${toolName} requires "spreadsheetId"`);
    const gsReq = async (p: string, init?: RequestInit) => {
      const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}${p}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
        signal: AbortSignal.timeout(12_000),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message || `Google Sheets API error (${r.status})`);
      return j;
    };
    if (toolName === 'get_spreadsheet') return gsReq('');
    if (toolName === 'read_range') return gsReq(`/values/${encodeURIComponent(String(args.range || 'A1:Z50'))}`);
    if (toolName === 'append_rows') {
      const range = encodeURIComponent(String(args.range || 'A1'));
      return gsReq(`/values/${range}:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        body: JSON.stringify({ values: Array.isArray(args.values) ? args.values : [] }),
      });
    }
    throw new Error(`Unknown Google Sheets tool: ${toolName}`);
  }

  throw new Error(`Unsupported builtin external provider: ${serverId}`);
}
