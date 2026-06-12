#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { DataCollector } from './lib/collector.mjs';
import { analyze as quantAnalyze, toMarkdown as quantToMarkdown } from './lib/quant-engine.mjs';
import { gatherMatchIntel, intelToMarkdown } from './lib/search.mjs';
import { fetchWinDrawWin } from './lib/win-draw-win.mjs';
import { resolveMatch } from './resolve_match.mjs';
import { parseArgs, toJson } from './lib/common.mjs';
import { getTavilyApiKey } from './lib/env.mjs';

function isBadName(value) {
  const s = String(value || '').trim();
  if (!s) return true;
  if (/[�]/.test(s)) return true;
  return /缇庡浗|宸存媺|鍦�|鐩|婢|鏄�|鏃|鍗|涓|瀹/.test(s);
}

function pickText(preferred, fallback) {
  if (!isBadName(preferred)) return preferred;
  if (!isBadName(fallback)) return fallback;
  return preferred || fallback || '';
}

function pickMatchInfo(matchId, data, resolvedMatch) {
  const mi = data.analysis?.matchInfo || {};
  return {
    id: String(matchId),
    league: pickText(resolvedMatch?.league, mi.league),
    home: pickText(resolvedMatch?.home, mi.home),
    away: pickText(resolvedMatch?.away, mi.away),
    time: mi.time || resolvedMatch?.time || '',
    venue: mi.venue || '',
    weather: [mi.weather, mi.temperature].filter(Boolean).join(' ')
  };
}

function summarizeData(matchInfo, data) {
  const lines = [
    '# Titan007 Match Data',
    '',
    `- Match ID: ${matchInfo.id}`,
    `- Match: ${matchInfo.home || '主队'} vs ${matchInfo.away || '客队'}`,
    `- League: ${matchInfo.league || '-'}`,
    `- Time: ${matchInfo.time || '-'}`,
    matchInfo.weather ? `- Weather: ${matchInfo.weather}` : '',
    ''
  ].filter(Boolean);

  const wdw = data.winDrawWin?.summary || {};
  if (wdw.averageCurrent) {
    lines.push('## 1X2 Odds');
    lines.push(`- Average current: ${wdw.averageCurrent.win} / ${wdw.averageCurrent.draw} / ${wdw.averageCurrent.loss}`);
    if (wdw.impliedAverage) {
      lines.push(`- Implied probability: ${wdw.impliedAverage.win} / ${wdw.impliedAverage.draw} / ${wdw.impliedAverage.loss}`);
    }
    if (wdw.averageReturnRate) lines.push(`- Average return rate: ${wdw.averageReturnRate}`);
    if (wdw.movement) {
      lines.push(`- Movement: home down/up ${wdw.movement.winDown}/${wdw.movement.winUp}, draw down/up ${wdw.movement.drawDown}/${wdw.movement.drawUp}, away down/up ${wdw.movement.lossDown}/${wdw.movement.lossUp}`);
    }
    lines.push('');
  }

  const asian = data.asian?.keyOdds?.ao;
  if (asian) {
    lines.push('## Asian Handicap');
    lines.push(`- Main: initial ${asian.initialHome ?? '-'} ${asian.initialHandicap ?? '-'} ${asian.initialAway ?? '-'}`);
    lines.push(`- Current: ${asian.currentHome ?? '-'} ${asian.currentHandicap ?? '-'} ${asian.currentAway ?? '-'}`);
    lines.push('');
  }

  const ou = data.overunder?.keyOdds?.ao;
  if (ou) {
    lines.push('## Over/Under');
    lines.push(`- Main: initial ${ou.initialOver ?? '-'} ${ou.initialLine ?? '-'} ${ou.initialUnder ?? '-'}`);
    lines.push(`- Current: ${ou.currentOver ?? '-'} ${ou.currentLine ?? '-'} ${ou.currentUnder ?? '-'}`);
    lines.push('');
  }

  const corner = data.corner || {};
  if (corner.mainLine) {
    lines.push('## Corners');
    lines.push(`- Current: ${corner.mainOver ?? '-'} ${corner.mainLine ?? '-'} ${corner.mainUnder ?? '-'}`);
    lines.push('');
  }

  const stats = data.analysis || {};
  if (stats.homeStats?.total || stats.awayStats?.total || stats.preBriefing) {
    lines.push('## Team / Official Stats');
    if (stats.preBriefing) lines.push(`- Briefing: ${String(stats.preBriefing).slice(0, 500)}`);
    if (stats.homeStats?.total) lines.push(`- Home total: ${toJson(stats.homeStats.total)}`);
    if (stats.awayStats?.total) lines.push(`- Away total: ${toJson(stats.awayStats.total)}`);
    if (stats.handicapTrend) lines.push(`- Handicap trend: ${toJson(stats.handicapTrend)}`);
    lines.push('');
  }

  return lines.join('\n');
}

function buildHermesPrompt({ matchInfo, marketMarkdown, quantMarkdown, intelMarkdown }) {
  return [
    '你是足球数据分析助手。请基于 Titan007 采集数据、本地量化模型和公开情报，给出谨慎的赛前分析。',
    '',
    '要求：',
    '- 不承诺命中率，不使用“稳赚、必中”等表述。',
    '- 先说明数据质量和缺口，再给判断。',
    '- 分开分析胜平负、亚洲让球、大小球、角球；没有数据的项目明确跳过。',
    '- 给出 0-100 置信度，并说明主要反证风险。',
    '- 输出中文。',
    '',
    `比赛：${matchInfo.home || '主队'} vs ${matchInfo.away || '客队'} (${matchInfo.league || '未知赛事'})`,
    '',
    marketMarkdown,
    '',
    quantMarkdown,
    '',
    intelMarkdown
  ].join('\n');
}

async function collectMatchData(matchId) {
  const collector = new DataCollector();
  const [core, wdw] = await Promise.allSettled([
    collector.fetchAll(matchId),
    fetchWinDrawWin(matchId)
  ]);
  const data = core.status === 'fulfilled'
    ? core.value
    : { matchId, fetchTime: new Date().toISOString(), analysis: { error: core.reason?.message || 'collector failed' } };
  data.winDrawWin = wdw.status === 'fulfilled' ? wdw.value : { error: wdw.reason?.message || '1x2 fetch failed' };
  return data;
}

async function analyzeMatch(options = {}) {
  let matchId = String(options.matchId || '').trim();
  let resolvedMatch = null;

  if (!matchId) {
    const resolved = await resolveMatch({
      home: options.home,
      away: options.away,
      league: options.league,
      url: options.todayUrl,
      minScore: options.minScore
    });
    if (!resolved.ok) {
      return {
        ok: false,
        stage: 'resolve',
        error: resolved.error,
        candidates: resolved.candidates
      };
    }
    resolvedMatch = resolved.match;
    matchId = resolved.match.id;
  }

  const data = await collectMatchData(matchId);
  const matchInfo = pickMatchInfo(matchId, data, resolvedMatch);
  const marketMarkdown = summarizeData(matchInfo, data);
  const quantInput = {
    winDrawWin: data.winDrawWin || {},
    asian: data.asian || {},
    overunder: data.overunder || {},
    analysis: data.analysis || {}
  };
  const quant = quantAnalyze(quantInput, data.analysis?.recentStats || null);
  const quantMarkdown = quantToMarkdown(quant);

  const tavily = getTavilyApiKey(options.tavilyApiKey);
  let intel = { ok: false, errors: ['Search disabled'] };
  if (options.search !== false) {
    intel = await gatherMatchIntel({
      home: matchInfo.home || options.home,
      away: matchInfo.away || options.away,
      league: matchInfo.league || options.league,
      tavilyApiKey: tavily.key
    });
  }
  const intelMarkdown = options.search === false
    ? '## Web Intelligence\nSearch disabled by caller.'
    : intelToMarkdown(intel);

  const llmPrompt = buildHermesPrompt({ matchInfo, marketMarkdown, quantMarkdown, intelMarkdown });
  return {
    ok: true,
    matchId,
    resolvedMatch,
    matchInfo,
    fetchedAt: data.fetchTime || new Date().toISOString(),
    marketMarkdown,
    quant,
    quantMarkdown,
    intel,
    intelMarkdown,
    searchConfig: {
      enabled: options.search !== false,
      tavilyKeyPresent: Boolean(tavily.key),
      tavilyKeySource: tavily.source
    },
    llmPrompt,
    data
  };
}

function markdownOutput(result) {
  if (!result.ok) {
    const lines = ['# Match Resolve Failed', '', result.error || 'unknown error', ''];
    if (result.candidates?.length) {
      lines.push('## Candidates');
      for (const c of result.candidates) {
        lines.push(`- ${c.id} | score=${c.matchScore} | ${c.league} | ${c.time || '-'} | ${c.home} vs ${c.away}`);
      }
    }
    return lines.join('\n');
  }
  return [
    '# Hermes Football Prediction Context',
    '',
    `Match ID: ${result.matchId}`,
    '',
    '## Prompt For Hermes LLM',
    '',
    result.llmPrompt
  ].join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const matchId = args['match-id'] || args.id || args._[0] || '';
  const result = await analyzeMatch({
    matchId,
    home: args.home || args.h || (!matchId ? args._[0] : ''),
    away: args.away || args.a || (!matchId ? args._[1] : ''),
    league: args.league || args.l || '',
    tavilyApiKey: args['tavily-key'] || '',
    search: args.search !== false,
    minScore: args['min-score'],
    todayUrl: args['today-url']
  });
  console.log(args.json ? toJson(result) : markdownOutput(result));
  if (!result.ok) process.exitCode = 2;
}

const isCli = typeof process !== 'undefined' &&
  process.argv?.[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  main().catch(err => {
    console.error(toJson({ ok: false, error: err.message, stack: err.stack }));
    process.exitCode = 1;
  });
}

export { analyzeMatch, buildHermesPrompt, collectMatchData };
