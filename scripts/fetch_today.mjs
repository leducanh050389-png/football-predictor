#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import {
  extractAttrs,
  extractCells,
  extractLinks,
  fetchText,
  parseArgs,
  stripTags,
  toJson
} from './lib/common.mjs';

const TITAN_TODAY_URL = 'https://live.titan007.com/oldIndexall.aspx';
const TITAN_BFDATA_URL = 'https://live.titan007.com/vbsxml/bfdata_ut.js?r=007';

const LEAGUE_PRIORITY = [
  { score: 100, patterns: ['世界杯', 'FIFA', '欧洲杯', '美洲杯', '亚洲杯', '欧冠', '欧罗巴', 'Champions', 'Europa'] },
  { score: 80, patterns: ['英超', '西甲', '德甲', '意甲', '法甲', 'Premier League', 'La Liga', 'Bundesliga', 'Serie A', 'Ligue 1'] },
  { score: 60, patterns: ['荷甲', '葡超', '比甲', '土超', '俄超', '英冠', '美职', 'MLS', 'J联赛', 'K联赛', '中超', '澳超', '巴西', '阿根廷'] }
];

function getLeaguePriority(league) {
  const s = String(league || '');
  for (const tier of LEAGUE_PRIORITY) {
    if (tier.patterns.some(p => s.includes(p))) return tier.score;
  }
  return 20;
}

function getLeagueTier(score) {
  if (score >= 100) return 'top';
  if (score >= 80) return 'major';
  if (score >= 60) return 'popular';
  return 'other';
}

function cleanText(value) {
  return String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function isNoiseText(value) {
  const t = cleanText(value);
  if (!t) return true;
  if (/^\d{1,2}:\d{2}$/.test(t)) return true;
  if (/^\d+\s*[-:]\s*\d+$/.test(t)) return true;
  if (/^\d+(?:\.\d+)?%?$/.test(t)) return true;
  if (/^(析|欧|亚|大|角|荐|情报|走势|指数|资料|视频|动画|直播|置顶|功能|半场|完场|未开|推迟)$/i.test(t)) return true;
  if (/EuropeOdds|AsianOdds|OverDown|addConcern|advices/i.test(t)) return true;
  return false;
}

function isTeamLike(value) {
  const t = cleanText(value);
  if (isNoiseText(t)) return false;
  if (t.length < 2 || t.length > 40) return false;
  if (!/[\u4e00-\u9fa5A-Za-z]/.test(t)) return false;
  if (/联赛|杯|组|赛季|排名|天气|时间|公司|主胜|客胜|平局|大小|角球|让球|盘口/.test(t)) return false;
  return true;
}

function pickMatchId(rowTag, rowHtml) {
  const attrs = extractAttrs(rowTag || '');
  const attrId = attrs.mid || attrs.matchid || attrs['data-id'] || '';
  if (/^\d{6,8}$/.test(attrId)) return attrId;
  const idAttr = attrs.id || '';
  const idM = idAttr.match(/^m_(\d{6,8})$/i);
  if (idM) return idM[1];
  const patterns = [
    /EuropeOdds\((\d{6,8})\)/i,
    /advices\((\d{6,8})\)/i,
    /addConcern\((\d{6,8})/i,
    /(?:detail|analysis|zjAnalysis)\/(\d{6,8})(?:cn|sb)?\.htm/i,
    /oddslist\/(\d{6,8})\.htm/i,
    /[?&](?:id|sid)=(\d{6,8})/i
  ];
  for (const re of patterns) {
    const m = rowHtml.match(re);
    if (m) return m[1];
  }
  return '';
}

function pickLeague(cells, links) {
  const leagueLink = links.find(a => /SubLeague|SclassID|league/i.test(a.href) && a.text);
  if (leagueLink) return cleanText(leagueLink.text);

  const classCell = cells.find(c => {
    const cls = String(c.attrs.class || '').toLowerCase();
    return (cls.includes('league') || cls.includes('sclass') || cls.includes('lg')) && c.text;
  });
  if (classCell) return cleanText(classCell.text);

  const fallback = cells.find(c => {
    const t = cleanText(c.text);
    return t.length >= 2 &&
      t.length <= 24 &&
      /[\u4e00-\u9fa5A-Za-z]/.test(t) &&
      !isNoiseText(t) &&
      /联赛|杯|超|甲|乙|冠|锦|League|Cup|Liga|Serie|World|FIFA/i.test(t);
  });
  return fallback ? cleanText(fallback.text) : '';
}

function pickTeams(rowAttrs, cells, links, league) {
  const attrHome = rowAttrs.home || rowAttrs.hteam || rowAttrs['data-home'] || '';
  const attrAway = rowAttrs.away || rowAttrs.ateam || rowAttrs['data-away'] || '';
  if (isTeamLike(attrHome) && isTeamLike(attrAway)) {
    return [cleanText(attrHome), cleanText(attrAway)];
  }

  let home = '';
  let away = '';
  for (const c of cells) {
    const cls = String(c.attrs.class || '').toLowerCase();
    if (!home && /(home|hteam|team1)/.test(cls) && isTeamLike(c.text)) home = cleanText(c.text);
    if (!away && /(away|ateam|team2)/.test(cls) && isTeamLike(c.text)) away = cleanText(c.text);
  }
  if (home && away) return [home, away];

  const linkTeams = [];
  for (const link of links) {
    const href = String(link.href || '');
    const text = cleanText(link.text);
    if (!isTeamLike(text) || text === league) continue;
    if (/SubLeague|EuropeOdds|AsianOdds|OverDown|Corner|advices|addConcern|oddslist/i.test(href)) continue;
    if (!linkTeams.includes(text)) linkTeams.push(text);
  }
  if (linkTeams.length >= 2) return [linkTeams[0], linkTeams[1]];

  const candidates = [];
  for (const c of cells) {
    const text = cleanText(c.text);
    if (!isTeamLike(text) || text === league) continue;
    if (!candidates.includes(text)) candidates.push(text);
  }
  return [candidates[0] || '', candidates[1] || ''];
}

function decodeJsString(value) {
  try {
    return JSON.parse(`"${String(value || '').replace(/"/g, '\\"')}"`);
  } catch {
    return String(value || '')
      .replace(/\\r/g, '\r')
      .replace(/\\n/g, '\n')
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
}

function parseBfDataMatches(js) {
  const matches = [];
  const seen = new Set();
  const re = /A\[(\d+)\]\s*=\s*"([\s\S]*?)"\.split\('\^'\);/g;
  let m;
  while ((m = re.exec(js || '')) !== null) {
    const fields = decodeJsString(m[2]).split('^');
    const id = fields[0] || '';
    if (!/^\d{6,8}$/.test(id) || seen.has(id)) continue;
    seen.add(id);

    const league = stripTags(fields[2] || fields[3] || '') || '未知赛事';
    const home = stripTags(fields[5] || fields[6] || '') || '主队';
    const away = stripTags(fields[8] || fields[9] || '') || '客队';
    const time = cleanText(fields[11] || '');
    const state = Number(fields[13]);
    const homeScore = fields[14] ?? '';
    const awayScore = fields[15] ?? '';
    const hasScore = /^-?\d+$/.test(homeScore) && /^-?\d+$/.test(awayScore) && state !== 0;
    const score = hasScore ? `${homeScore}:${awayScore}` : '';
    const status = state === 0 ? 'upcoming' : state === -1 ? 'finished' : 'live';
    const priority = getLeaguePriority(league);

    matches.push({
      id,
      league,
      home,
      away,
      time,
      score,
      status,
      leaguePriority: priority,
      leagueTier: getLeagueTier(priority),
      source: 'titan007-bfdata'
    });
  }

  return matches.sort((a, b) => {
    if (b.leaguePriority !== a.leaguePriority) return b.leaguePriority - a.leaguePriority;
    return String(a.time || '').localeCompare(String(b.time || ''));
  });
}

function parseTodayMatches(html) {
  const matches = [];
  const seen = new Set();
  const rowRe = /<tr\b([^>]*)>[\s\S]*?<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html || '')) !== null) {
    const rowTag = m[1] || '';
    const rowHtml = m[0];
    const id = pickMatchId(rowTag, rowHtml);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const rowAttrs = extractAttrs(rowTag);
    const cells = extractCells(rowHtml);
    const links = extractLinks(rowHtml);
    const rowText = cleanText(cells.map(c => c.text).join(' | ') || stripTags(rowHtml));
    const league = pickLeague(cells, links) || '未知赛事';
    const [home, away] = pickTeams(rowAttrs, cells, links, league);
    const time = (rowText.match(/\b(\d{1,2}:\d{2})\b/) || [,''])[1];
    const scoreText = rowText.replace(/\b\d{1,2}:\d{2}\b/g, ' ');
    const scoreM = scoreText.match(/\b(\d{1,2})\s*[-:]\s*(\d{1,2})\b/);
    const score = scoreM ? `${scoreM[1]}:${scoreM[2]}` : '';

    let status = score ? 'live' : 'upcoming';
    if (/完场|全场|结束|FT/i.test(rowText)) status = 'finished';
    if (/上半|下半|加时|点球|进行/i.test(rowText)) status = 'live';
    if (/未开|待定|延期|推迟/i.test(rowText)) status = 'upcoming';

    const priority = getLeaguePriority(league);
    matches.push({
      id,
      league,
      home: home || '主队',
      away: away || '客队',
      time,
      score,
      status,
      leaguePriority: priority,
      leagueTier: getLeagueTier(priority),
      source: 'titan007-oldIndexall'
    });
  }

  return matches.sort((a, b) => {
    if (b.leaguePriority !== a.leaguePriority) return b.leaguePriority - a.leaguePriority;
    return String(a.time || '').localeCompare(String(b.time || ''));
  });
}

async function fetchTodayMatches(options = {}) {
  if (options.js) {
    return parseBfDataMatches(options.js).map(m => ({ ...m, sourceUrl: options.url || TITAN_BFDATA_URL }));
  }
  if (!options.html) {
    const dataUrl = options.dataUrl || TITAN_BFDATA_URL;
    const js = await fetchText(dataUrl, { referer: TITAN_TODAY_URL });
    const jsMatches = parseBfDataMatches(js);
    if (jsMatches.length) return jsMatches.map(m => ({ ...m, sourceUrl: dataUrl }));
  }
  const url = options.url || TITAN_TODAY_URL;
  const html = options.html ?? await fetchText(url, { referer: 'https://live.titan007.com/' });
  return parseTodayMatches(html).map(m => ({ ...m, sourceUrl: url }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const matches = await fetchTodayMatches({ url: args.url || TITAN_TODAY_URL });
  if (args.markdown) {
    console.log(`# Titan007 今日赛事\n\n共 ${matches.length} 场。\n`);
    for (const m of matches) {
      console.log(`- ${m.id} | ${m.time || '-'} | ${m.league} | ${m.home} vs ${m.away} | ${m.status}`);
    }
    return;
  }
  console.log(toJson({ ok: true, source: matches[0]?.sourceUrl || TITAN_BFDATA_URL, count: matches.length, matches }));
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

export { fetchTodayMatches, getLeaguePriority, parseBfDataMatches, parseTodayMatches, TITAN_BFDATA_URL, TITAN_TODAY_URL };
