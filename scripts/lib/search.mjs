const SEARCH_TIMEOUT_MS = 12000;
const MAX_RESULTS_PER_QUERY = 6;
const TAVILY_API_URL = 'https://api.tavily.com/search';

async function fetchWithTimeout(url, options = {}, timeout = SEARCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(s) {
  if (!s) return '';
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)));
}

function stripTags(html) {
  return decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

const TEAM_ALIASES = new Map([
  ['美国', 'United States USA USMNT'],
  ['巴拉圭', 'Paraguay'],
  ['加拿大', 'Canada'],
  ['波黑', 'Bosnia Herzegovina'],
  ['韩国', 'South Korea'],
  ['捷克', 'Czech Republic'],
  ['阿根廷', 'Argentina'],
  ['法国', 'France'],
  ['英格兰', 'England'],
  ['德国', 'Germany'],
  ['巴西', 'Brazil'],
  ['西班牙', 'Spain'],
  ['葡萄牙', 'Portugal'],
  ['荷兰', 'Netherlands'],
  ['意大利', 'Italy'],
  ['日本', 'Japan'],
  ['墨西哥', 'Mexico'],
  ['乌拉圭', 'Uruguay']
]);

function searchName(name) {
  const n = String(name || '').trim();
  return [n, TEAM_ALIASES.get(n)].filter(Boolean).join(' ');
}

function uddg(href) {
  try {
    const m = href.match(/[?&]uddg=([^&]+)/);
    if (m) return decodeURIComponent(m[1]);
  } catch {}
  return href;
}

async function searchTavily(query, apiKey) {
  const token = String(apiKey || '').trim();
  if (!token) return [];
  const resp = await fetchWithTimeout(TAVILY_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      include_answer: true,
      include_raw_content: false,
      max_results: MAX_RESULTS_PER_QUERY
    })
  });
  if (!resp.ok) throw new Error(`Tavily HTTP ${resp.status}`);
  const data = await resp.json();
  const results = (data.results || []).map(r => ({
    title: r.title || '',
    snippet: String(r.content || r.snippet || '').slice(0, 900),
    url: r.url || '',
    source: 'tavily'
  }));
  if (data.answer) {
    results.unshift({
      title: '[Tavily answer]',
      snippet: String(data.answer).slice(0, 400),
      url: '',
      source: 'tavily-answer'
    });
  }
  return results;
}

async function searchDuckLite(query) {
  const url = 'https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(query);
  const resp = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      'Accept': 'text/html,application/xhtml+xml'
    }
  });
  if (!resp.ok) throw new Error(`DuckDuckGo Lite HTTP ${resp.status}`);
  const html = await resp.text();
  const results = [];
  const linkRe = /<a[^>]+class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi;
  let m;
  const snippets = [];
  while ((m = snippetRe.exec(html)) !== null) snippets.push(stripTags(m[1]));
  let i = 0;
  while ((m = linkRe.exec(html)) !== null && results.length < MAX_RESULTS_PER_QUERY) {
    results.push({
      title: stripTags(m[2]),
      snippet: snippets[i++] || '',
      url: uddg(decodeEntities(m[1])),
      source: 'duckduckgo-lite'
    });
  }
  return results;
}

async function searchBing(query) {
  const url = 'https://www.bing.com/search?q=' + encodeURIComponent(query) + '&setlang=zh-CN';
  const resp = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      'Accept': 'text/html,application/xhtml+xml'
    }
  });
  if (!resp.ok) throw new Error(`Bing HTTP ${resp.status}`);
  const html = await resp.text();
  const results = [];
  const blockRe = /<li class="b_algo">[\s\S]*?<h2>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = blockRe.exec(html)) !== null && results.length < MAX_RESULTS_PER_QUERY) {
    const snippet = (m[3].match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [,''])[1];
    results.push({
      title: stripTags(m[2]),
      snippet: stripTags(snippet),
      url: decodeEntities(m[1]),
      source: 'bing'
    });
  }
  return results;
}

async function runQuery(query, tavilyApiKey) {
  const errors = [];
  if (tavilyApiKey) {
    try {
      const r = await searchTavily(query, tavilyApiKey);
      if (r.length) return { ok: true, source: 'tavily', results: r, errors };
    } catch (e) { errors.push(`tavily: ${e.message}`); }
  }
  try {
    const r = await searchDuckLite(query);
    if (r.length) return { ok: true, source: 'duckduckgo-lite', results: r, errors };
  } catch (e) { errors.push(`duckduckgo-lite: ${e.message}`); }
  try {
    const r = await searchBing(query);
    if (r.length) return { ok: true, source: 'bing', results: r, errors };
  } catch (e) { errors.push(`bing: ${e.message}`); }
  return { ok: false, source: 'none', results: [], errors };
}

async function gatherMatchIntel({ home, away, league, tavilyApiKey } = {}) {
  const h = String(home || '').trim();
  const a = String(away || '').trim();
  const l = String(league || '').trim();
  if (!h || !a) return { ok: false, gathered: [], errors: ['Missing team names'] };

  const hs = searchName(h);
  const as = searchName(a);
  const queries = [
    `${hs} ${as} ${l} injury lineup news`,
    `${hs} vs ${as} prediction team news`,
    `${h} ${a} ${l} 伤停 阵容 新闻`
  ].filter(Boolean);

  const gathered = [];
  const seen = new Set();
  const errors = [];
  let source = 'none';
  for (const q of queries) {
    const res = await runQuery(q, tavilyApiKey);
    source = res.source !== 'none' ? res.source : source;
    errors.push(...(res.errors || []));
    for (const item of res.results || []) {
      const key = item.url || item.title;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      gathered.push({ ...item, query: q });
      if (gathered.length >= 10) break;
    }
    if (gathered.length >= 10) break;
  }
  return {
    ok: gathered.length > 0,
    source,
    gathered,
    errors,
    searchedAt: new Date().toISOString()
  };
}

function intelToMarkdown(intel) {
  if (!intel || !intel.ok) {
    const err = intel?.errors?.length ? `\n- ${intel.errors.slice(0, 5).join('\n- ')}` : '';
    return `## Web Intelligence\nNo reliable web intelligence was gathered.${err}`;
  }
  const lines = [
    `## Web Intelligence`,
    `- Source: ${intel.source}`,
    `- Searched at: ${intel.searchedAt || new Date().toISOString()}`,
    ''
  ];
  intel.gathered.slice(0, 10).forEach((r, i) => {
    lines.push(`${i + 1}. **${r.title || 'Untitled'}**`);
    if (r.snippet) lines.push(`   - ${r.snippet.slice(0, 260)}`);
    if (r.url) lines.push(`   - ${r.url}`);
  });
  return lines.join('\n');
}

export { gatherMatchIntel, intelToMarkdown, runQuery };
