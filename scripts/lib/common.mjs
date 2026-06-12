const DEFAULT_TIMEOUT_MS = 15000;

function parseArgs(argv = []) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const raw = item.slice(2);
    if (raw.startsWith('no-')) {
      args[raw.slice(3)] = false;
      continue;
    }
    const eq = raw.indexOf('=');
    if (eq >= 0) {
      args[raw.slice(0, eq)] = raw.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[raw] = next;
      i++;
    } else {
      args[raw] = true;
    }
  }
  return args;
}

function decodeEntities(value) {
  if (!value) return '';
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(html) {
  return decodeEntities(String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAttrs(tagText) {
  const attrs = {};
  const re = /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tagText || '')) !== null) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

function extractCells(rowHtml) {
  const cells = [];
  const re = /<(?:td|th)\b([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi;
  let m;
  while ((m = re.exec(rowHtml || '')) !== null) {
    cells.push({
      attrs: extractAttrs(m[1]),
      html: m[2],
      text: stripTags(m[2])
    });
  }
  return cells;
}

function extractLinks(html) {
  const links = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const attrs = extractAttrs(m[1]);
    links.push({
      href: attrs.href || '',
      text: stripTags(m[2])
    });
  }
  return links;
}

async function fetchText(url, options = {}) {
  const timeout = options.timeout ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': options.userAgent ||
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125 Safari/537.36',
        'Accept': options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': options.acceptLanguage || 'zh-CN,zh;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache',
        ...(options.referer ? { Referer: options.referer } : {}),
        ...(options.headers || {})
      },
      signal: controller.signal
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} - ${url}`);
    return decodeHtmlBuffer(await resp.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function replacementCount(text) {
  return (String(text || '').match(/\uFFFD/g) || []).length;
}

function decodeHtmlBuffer(buffer) {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const utf8Bad = replacementCount(utf8);
  if (utf8Bad === 0) return utf8;

  const charset = /charset=["']?\s*(gb2312|gbk|gb_2312|big5)/i.exec(utf8)?.[1] || 'gbk';
  try {
    const legacy = new TextDecoder(charset.toLowerCase() === 'gb_2312' ? 'gbk' : charset).decode(buffer);
    return replacementCount(legacy) <= utf8Bad ? legacy : utf8;
  } catch {
    return utf8;
  }
}

function normalizeTeamName(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)|（[^）]*）|\[[^\]]*\]|【[^】]*】/g, '')
    .replace(/\bfootball club\b|\bfc\b|\bsc\b|\bac\b|\bcf\b|\bafc\b/g, '')
    .replace(/足球俱乐部|俱乐部|足球队|球队|队/g, '')
    .replace(/[·.\-_'’`~!@#$%^&*+=:;，。、“”‘’：；！？\s]/g, '');
}

function levenshtein(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function nameScore(candidate, wanted) {
  const c = normalizeTeamName(candidate);
  const w = normalizeTeamName(wanted);
  if (!c || !w) return 0;
  if (c === w) return 50;
  if (c.includes(w) || w.includes(c)) {
    const short = Math.min(c.length, w.length);
    return Math.min(48, 34 + short * 2);
  }
  const dist = levenshtein(c, w);
  const maxLen = Math.max(c.length, w.length);
  const ratio = maxLen ? 1 - dist / maxLen : 0;
  return Math.max(0, Math.round(ratio * 38));
}

function toJson(value) {
  return JSON.stringify(value, null, 2);
}

export {
  decodeEntities,
  decodeHtmlBuffer,
  extractAttrs,
  extractCells,
  extractLinks,
  fetchText,
  nameScore,
  normalizeTeamName,
  parseArgs,
  stripTags,
  toJson
};
