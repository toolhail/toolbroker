const OFFICIAL_REGISTRY = 'https://registry.modelcontextprotocol.io/v0/servers';
const PULSE_API = 'https://api.pulsemcp.com/v0.1/servers';
// PulseMCP's open v0beta API was sunset in September 2026. Its replacement needs a
// key, so this source is skipped unless one is set rather than failing every run.
const PULSE_KEY = process.env.PULSEMCP_API_KEY || '';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'i', 'need', 'want', 'to', 'for', 'of', 'in', 'on', 'with',
  'my', 'me', 'and', 'or', 'that', 'can', 'get', 'find', 'from', 'into', 'using',
  'mcp', 'server', 'servers', 'tool', 'tools', 'agent',
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

async function fetchJson(url, attempt = 0, headers = {}) {
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': 'mcp-scout/0.1 (Apify actor)',
      ...headers,
    },
  });
  if (!res.ok) {
    // Retry only what can succeed on a second try. 410 Gone is permanent: retrying it
    // is what made every sunset PulseMCP call cost three requests and 1.2s of sleep.
    if (attempt < 2 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      return fetchJson(url, attempt + 1, headers);
    }
    throw new Error(`${url} -> HTTP ${res.status}`);
  }
  return res.json();
}

function commonPrefixLen(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

// True for exact matches and close word forms (scrape/scraping, database/data).
function fuzzyMatch(a, b) {
  if (a === b) return true;
  return commonPrefixLen(a, b) >= Math.max(4, Math.min(a.length, b.length) - 1);
}

export async function searchOfficialRegistry(query, limit = 30) {
  const url = `${OFFICIAL_REGISTRY}?search=${encodeURIComponent(query)}&limit=${limit}`;
  const data = await fetchJson(url);
  const items = data.servers || [];
  return items
    .map((item) => {
      const s = item.server ?? item;
      const meta =
        item._meta?.['io.modelcontextprotocol.registry/official'] ??
        s._meta?.['io.modelcontextprotocol.registry/official'] ??
        {};
      return {
        source: 'official-registry',
        name: s.name,
        title: s.title || null,
        description: s.description || '',
        version: s.version || null,
        remotes: (s.remotes || [])
          .map((r) => ({ type: r.type, url: r.url }))
          .filter((r) => r.url),
        packages: (s.packages || []).map((p) => ({
          registry: p.registryType || p.registry_name || p.registryName || null,
          identifier: p.identifier || p.name,
        })),
        repoUrl: s.repository?.url || null,
        website: s.websiteUrl || null,
        stars: null,
        updatedAt: meta.updatedAt || null,
      };
    })
    .filter((s) => s.name);
}

export async function searchPulseMcp(query, limit = 30) {
  const url = `${PULSE_API}?query=${encodeURIComponent(query)}&count_per_page=${limit}`;
  const data = await fetchJson(url, 0, { 'X-API-Key': PULSE_KEY });
  const items = data.servers || [];
  return items
    .map((s) => ({
      source: 'pulsemcp',
      name: s.name,
      title: s.name,
      description: s.short_description || '',
      version: null,
      remotes: (s.remotes || [])
        .map((r) => ({ type: r.transport || r.type || 'http', url: r.url }))
        .filter((r) => r.url),
      packages: s.package_name
        ? [{ registry: s.package_registry || 'npm', identifier: s.package_name }]
        : [],
      repoUrl: s.source_code_url || null,
      website: s.external_url || s.url || null,
      stars: typeof s.github_stars === 'number' ? s.github_stars : null,
      updatedAt: null,
    }))
    .filter((s) => s.name);
}

function dedupeKey(s) {
  if (s.repoUrl) return s.repoUrl.toLowerCase().replace(/\.git$/, '').replace(/\/+$/, '');
  return (s.title || s.name).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function scoreServer(s, queryTokens) {
  const nameTokens = tokenize(`${s.name} ${s.title || ''}`);
  const descTokens = tokenize(s.description);
  let score = 0;
  let matched = 0;
  for (const t of queryTokens) {
    let tokenScore = 0;
    if (nameTokens.includes(t)) tokenScore += 3;
    else if (nameTokens.some((w) => fuzzyMatch(t, w))) tokenScore += 1.5;
    if (descTokens.includes(t)) tokenScore += 1;
    else if (descTokens.some((w) => fuzzyMatch(t, w))) tokenScore += 0.5;
    if (tokenScore > 0) matched++;
    score += tokenScore;
  }
  if (score === 0) return 0; // no keyword relevance at all -> drop
  if (matched >= 2) score += (matched - 1) * 1.5; // reward covering more of the query
  if (s.stars) score += Math.min(3, Math.log10(s.stars + 1));
  if (s.remotes.length) score += 2; // hosted remote: usable immediately, no install
  if (s.packages.length) score += 1; // installable package
  if (s.updatedAt) {
    const ageDays = (Date.now() - new Date(s.updatedAt).getTime()) / 86400000;
    if (ageDays >= 0 && ageDays < 180) score += 1;
  }
  return score;
}

function slugFor(s) {
  return (
    (s.title || s.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'mcp-server'
  );
}

function buildSetup(s) {
  const slug = slugFor(s);
  const setups = [];
  const remote = s.remotes[0];
  if (remote) {
    setups.push({
      kind: 'remote',
      claudeCodeCommand: `claude mcp add --transport http ${slug} ${remote.url}`,
      jsonConfig: { mcpServers: { [slug]: { type: 'http', url: remote.url } } },
    });
  }
  const npmPkg = s.packages.find((p) => !p.registry || /npm/i.test(p.registry));
  if (npmPkg?.identifier) {
    setups.push({
      kind: 'npm',
      claudeCodeCommand: `claude mcp add ${slug} -- npx -y ${npmPkg.identifier}`,
      jsonConfig: { mcpServers: { [slug]: { command: 'npx', args: ['-y', npmPkg.identifier] } } },
    });
  }
  const pyPkg = s.packages.find((p) => /pypi/i.test(p.registry || ''));
  if (pyPkg?.identifier) {
    setups.push({
      kind: 'pypi',
      claudeCodeCommand: `claude mcp add ${slug} -- uvx ${pyPkg.identifier}`,
      jsonConfig: { mcpServers: { [slug]: { command: 'uvx', args: [pyPkg.identifier] } } },
    });
  }
  return setups;
}

function explain(s, queryTokens) {
  const hay = tokenize(`${s.name} ${s.title || ''} ${s.description}`);
  const matched = queryTokens.filter((t) => hay.some((w) => fuzzyMatch(t, w)));
  const reasons = [];
  if (matched.length) reasons.push(`matches: ${matched.join(', ')}`);
  if (s.remotes.length) reasons.push('hosted remote available (no install needed)');
  if (s.packages.length) reasons.push('installable package available');
  if (s.stars) reasons.push(`${s.stars} GitHub stars`);
  return reasons.join('; ');
}

export async function findMcpServers(query, { maxResults = 5, requireRemote = false } = {}) {
  const queryTokens = tokenize(query);
  // Registries do naive substring matching, so full sentences match nothing.
  // Fan out one search per keyword per source, then merge and rank locally.
  const searchTerms = queryTokens.length ? queryTokens.slice(0, 5) : [query.trim().toLowerCase()];
  const jobs = searchTerms.flatMap((term) => [
    searchOfficialRegistry(term, 20).catch((e) => new Error(`official "${term}": ${e.message}`)),
    // Without a key this would be a guaranteed 401 per term, so don't ask.
    ...(PULSE_KEY
      ? [searchPulseMcp(term, 20).catch((e) => new Error(`pulsemcp "${term}": ${e.message}`))]
      : []),
  ]);
  const settled = await Promise.all(jobs);
  const all = settled.filter((r) => Array.isArray(r)).flat();
  const sourceErrors = settled.filter((r) => r instanceof Error).map((e) => e.message);

  const byKey = new Map();
  // A registry lists several versions of one server and does not always fill the same
  // fields in each, so copies of a single server can carry different repoUrls (or none).
  // dedupeKey prefers repoUrl, so those copies would key apart and the same server would
  // be emitted twice, costing a result slot. The registry id is what settles identity.
  const keyByName = new Map();
  for (const s of all) {
    const id = (s.name || '').toLowerCase();
    const key = (id && keyByName.get(id)) || dedupeKey(s);
    if (id) keyByName.set(id, key);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...s, source: [s.source] });
    } else {
      existing.stars = existing.stars ?? s.stars;
      if (!existing.remotes.length) existing.remotes = s.remotes;
      if (!existing.packages.length) existing.packages = s.packages;
      if (s.description.length > existing.description.length) existing.description = s.description;
      existing.updatedAt = existing.updatedAt ?? s.updatedAt;
      existing.repoUrl = existing.repoUrl ?? s.repoUrl;
      existing.website = existing.website ?? s.website;
      existing.version = existing.version ?? s.version;
      // Name each registry once: three copies from one registry is not three sources.
      if (!existing.source.includes(s.source)) existing.source.push(s.source);
    }
  }
  for (const v of byKey.values()) v.source = v.source.join('+');

  let candidates = [...byKey.values()];
  if (requireRemote) candidates = candidates.filter((s) => s.remotes.length > 0);

  const results = candidates
    .map((s) => ({ ...s, score: Number(scoreServer(s, queryTokens).toFixed(2)) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((s, i) => ({
      rank: i + 1,
      ...s,
      why: explain(s, queryTokens),
      setup: buildSetup(s),
    }));

  return { query, results, totalCandidates: candidates.length, sourceErrors };
}
