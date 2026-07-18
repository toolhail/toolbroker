#!/usr/bin/env node
// Aggregates revenue + usage across all ToolBroker projects into data.js, which
// the dashboard reads. Config-driven: add a project to projects.config.json and
// it shows up here automatically. Extensible source types: "ledger", "apify", "none".
//
// Run:  node aggregate.js         (optionally with APIFY_TOKEN set for live Apify stats)

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(await readFile(path.join(__dirname, 'projects.config.json'), 'utf8'));

async function fromLedger(srcPath) {
  let raw = '';
  try {
    raw = await readFile(path.join(__dirname, srcPath), 'utf8');
  } catch {
    return { revenueUsd: 0, calls: 0, metrics: { note: 'no ledger yet' }, recent: [] };
  }
  const rows = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ok = rows.filter((r) => r.ok);
  const revenueUsd = rows.reduce((s, r) => s + (r.chargedUsd || 0), 0);
  const marginUsd = rows.reduce((s, r) => s + (r.gatewayFeeUsd || 0), 0);
  const recent = rows.slice(-12).reverse().map((r) => ({
    ts: r.ts, tool: r.toolName, target: r.target, ok: r.ok, usd: r.chargedUsd || 0,
  }));
  return {
    revenueUsd: round(revenueUsd),
    calls: rows.length,
    metrics: {
      successRate: rows.length ? round((ok.length / rows.length) * 100, 1) + '%' : 'n/a',
      marginUsd: round(marginUsd),
      failed: rows.length - ok.length,
    },
    recent,
  };
}

async function fromApify(source) {
  const token = process.env.APIFY_TOKEN;
  if (!token) {
    return {
      revenueUsd: null,
      calls: null,
      metrics: { note: 'set APIFY_TOKEN to auto-pull runs/revenue' },
      recent: [],
    };
  }
  try {
    const res = await fetch(
      `https://api.apify.com/v2/acts/${source.actorId}/runs?token=${token}&limit=100&desc=1`,
      { headers: { accept: 'application/json' } }
    );
    const data = await res.json();
    const runs = data?.data?.items || [];
    const calls = runs.length;
    return {
      revenueUsd: round(calls * (source.unitPriceUsd || 0) * 0.8), // ~80% dev share, rough
      calls,
      metrics: { estimated: true, unitPriceUsd: source.unitPriceUsd, runsPulled: calls },
      recent: runs.slice(0, 12).map((r) => ({ ts: r.startedAt, tool: 'task-search', target: 'apify', ok: r.status === 'SUCCEEDED', usd: source.unitPriceUsd })),
    };
  } catch (e) {
    return { revenueUsd: null, calls: null, metrics: { note: 'apify fetch failed: ' + e.message }, recent: [] };
  }
}

function round(n, d = 4) {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
}

const projects = [];
for (const p of cfg.projects) {
  let data = { revenueUsd: 0, calls: 0, metrics: {}, recent: [] };
  if (p.source.type === 'ledger') data = await fromLedger(p.source.path);
  else if (p.source.type === 'apify') data = await fromApify(p.source);
  projects.push({ ...p, ...data });
}

const totals = {
  revenueUsd: round(projects.reduce((s, p) => s + (p.revenueUsd || 0), 0)),
  calls: projects.reduce((s, p) => s + (p.calls || 0), 0),
  liveProjects: projects.filter((p) => p.status === 'live' || p.status === 'sandbox').length,
  totalProjects: projects.length,
};

const payload = { generatedAt: new Date().toISOString(), totals, projects };
await writeFile(
  path.join(__dirname, 'data.js'),
  // Escape "<" so a ledger-derived string can never break out of the <script> tag,
  // even if this data is ever inlined into HTML instead of loaded externally.
  `window.DASHBOARD_DATA = ${JSON.stringify(payload, null, 2).replace(/</g, '\\u003c')};\n`,
  'utf8'
);
console.log(`data.js written — ${projects.length} projects, $${totals.revenueUsd} total revenue, ${totals.calls} calls.`);
