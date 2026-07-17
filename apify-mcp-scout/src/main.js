import { Actor, log } from 'apify';
import { findMcpServers } from './search.js';

await Actor.init();

const input = (await Actor.getInput()) ?? {};
const query = (input.query || '').trim();
const maxResults = Math.min(Math.max(Number(input.maxResults) || 5, 1), 25);
const requireRemote = Boolean(input.requireRemote);

if (!query) {
  throw new Error('Missing required input "query" — describe the task you need an MCP server for.');
}

log.info(`Searching MCP registries for: "${query}"`);
const output = await findMcpServers(query, { maxResults, requireRemote });
log.info(`Top ${output.results.length} of ${output.totalCandidates} candidates selected.`);
if (output.sourceErrors.length) {
  log.warning(`Some sources failed: ${output.sourceErrors.join(' | ')}`);
}

// Pay-per-event charge; no-ops gracefully when monetization isn't enabled (e.g. local runs).
try {
  await Actor.charge({ eventName: 'task-search', count: 1 });
} catch (err) {
  log.debug(`Charge skipped: ${err.message}`);
}

await Actor.pushData(output.results);
await Actor.setValue('OUTPUT', output);
await Actor.exit();
