#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetchTodayMatches } from './fetch_today.mjs';
import { nameScore, parseArgs, toJson } from './lib/common.mjs';

const DEFAULT_MIN_SCORE = 65;
const AMBIGUOUS_GAP = 8;

function matchScore(match, input) {
  const home = input.home || '';
  const away = input.away || '';
  const league = input.league || '';

  const direct = nameScore(match.home, home) + nameScore(match.away, away);
  const reversed = nameScore(match.home, away) + nameScore(match.away, home) - 8;
  const orientation = reversed > direct ? 'reversed' : 'direct';
  let score = Math.max(direct, reversed);
  if (league) score += Math.round(nameScore(match.league, league) * 0.35);
  if (match.home === '主队' || match.away === '客队') score -= 20;

  return {
    ...match,
    matchScore: Math.max(0, score),
    orientation
  };
}

async function resolveMatch(options = {}) {
  const home = String(options.home || '').trim();
  const away = String(options.away || '').trim();
  if (!home || !away) {
    return { ok: false, error: '需要提供 home 和 away 两个队名。', candidates: [] };
  }

  const matches = options.matches || await fetchTodayMatches({ url: options.url });
  const ranked = matches
    .map(m => matchScore(m, { home, away, league: options.league || '' }))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, options.limit || 8);

  const minScore = Number(options.minScore || DEFAULT_MIN_SCORE);
  const best = ranked[0] || null;
  const second = ranked[1] || null;
  if (!best || best.matchScore < minScore) {
    return {
      ok: false,
      error: '未在 Titan007 今日赛事里匹配到足够可信的比赛。',
      candidates: ranked
    };
  }
  if (second && second.matchScore >= minScore && best.matchScore - second.matchScore < AMBIGUOUS_GAP) {
    return {
      ok: false,
      error: '匹配结果不唯一，需要用户确认 matchId。',
      candidates: ranked
    };
  }

  return { ok: true, match: best, candidates: ranked };
}

function formatHuman(result) {
  if (result.ok) {
    const m = result.match;
    return [
      `匹配成功：${m.id}`,
      `${m.league} | ${m.time || '-'} | ${m.home} vs ${m.away}`,
      `score=${m.matchScore}, orientation=${m.orientation}`
    ].join('\n');
  }
  const lines = [`匹配失败：${result.error}`, '', '候选：'];
  for (const m of result.candidates || []) {
    lines.push(`- ${m.id} | ${m.matchScore} | ${m.league} | ${m.time || '-'} | ${m.home} vs ${m.away}`);
  }
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = await resolveMatch({
    home: args.home || args.h || args._[0],
    away: args.away || args.a || args._[1],
    league: args.league || args.l || '',
    url: args.url,
    minScore: args['min-score']
  });
  console.log(args.markdown || args.human ? formatHuman(result) : toJson(result));
  if (!result.ok) process.exitCode = 2;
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

export { resolveMatch };
