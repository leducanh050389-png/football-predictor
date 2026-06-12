#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { getTavilyApiKey, maskSecret } from './lib/env.mjs';
import { parseArgs, toJson } from './lib/common.mjs';

async function testTavily(key) {
  const resp = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    body: JSON.stringify({
      query: 'Canada Bosnia football team news',
      search_depth: 'basic',
      include_answer: false,
      include_raw_content: false,
      max_results: 1
    })
  });
  if (!resp.ok) return { ok: false, status: resp.status, error: await resp.text() };
  const data = await resp.json();
  return { ok: true, status: resp.status, resultCount: Array.isArray(data.results) ? data.results.length : 0 };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tavily = getTavilyApiKey(args['tavily-key']);
  const result = {
    ok: true,
    tavily: {
      present: Boolean(tavily.key),
      source: tavily.source,
      masked: maskSecret(tavily.key),
      loadedFiles: tavily.loadedFiles || []
    },
    note: tavily.key
      ? 'Tavily key is available to this Node process.'
      : 'Tavily key is missing. Set TAVILY_API_KEY in the process environment or create .env in the skill folder.'
  };
  if ((args.test || args['test-tavily']) && tavily.key) {
    result.tavily.test = await testTavily(tavily.key);
  }
  console.log(toJson(result));
  if (!tavily.key) process.exitCode = 2;
}

const isCli = typeof process !== 'undefined' &&
  process.argv?.[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  main().catch(err => {
    console.error(toJson({ ok: false, error: err.message }));
    process.exitCode = 1;
  });
}
