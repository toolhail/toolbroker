import { findMcpServers } from '../src/search.js';

const queries = [
  'send messages to slack channels',
  'scrape a website and extract structured data',
  'query a postgres database',
];

for (const q of queries) {
  const out = await findMcpServers(q, { maxResults: 3 });
  console.log(`\n=== "${q}" (${out.totalCandidates} candidates) ===`);
  for (const r of out.results) {
    console.log(`${r.rank}. [score ${r.score}] ${r.title || r.name}`);
    console.log(`   ${r.description.slice(0, 100)}`);
    console.log(`   why: ${r.why}`);
    if (r.setup[0]) console.log(`   setup: ${r.setup[0].claudeCodeCommand}`);
  }
  if (out.sourceErrors.length) console.log('   source errors:', out.sourceErrors);
}
