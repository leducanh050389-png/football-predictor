---
name: football-predictor
description: Use this skill when the user asks for professional football match analysis between Team A and Team B, especially with Chinese team names, Titan007 or 球探网 data collection, odds collection, local quant modeling, web intelligence, and Hermes-ready analysis context. Do not use it for generic football discussion that does not need match data collection.
---

# Football Predictor

## Overview

This skill turns a football match request into a Hermes-ready analysis context. The default input is home and away team names; the skill resolves the Titan007 match ID from the current Titan007 fixture list, collects odds and match data, runs local quant modeling, gathers web intelligence, and returns a prompt for the host Hermes LLM.

Use this skill when the user says things like "专业分析 A 队和 B 队", "分析 A vs B", "给我专业分析下这场比赛", or mentions Titan007, 球探网, 拉盘, 盘口采集, 比赛 ID, or Chinese team-name analysis using Titan007 data. If the user only asks for general football knowledge without a specific matchup or data collection, let the generic football analysis skill handle it.

## Workflow

1. Prefer team names over match IDs.

```bash
node scripts/analyze_match.mjs --home "Team A" --away "Team B" --league "League Name"
```

2. If the user already has a Titan007 ID, use it directly.

```bash
node scripts/analyze_match.mjs --match-id 2984554
```

3. If the resolver returns candidates instead of one match, show the candidates and ask the user to confirm the `matchId`.

4. Submit the script's `llmPrompt` to the host Hermes LLM. Do not ask for a separate third-party model API key.

## Scripts

- `scripts/fetch_today.mjs`: fetches and parses today's Titan007 fixture data from `https://live.titan007.com/vbsxml/bfdata_ut.js?r=007`, with HTML fallback.
- `scripts/resolve_match.mjs`: resolves `home` + `away` into a Titan007 `matchId`.
- `scripts/analyze_match.mjs`: collects Titan007 odds, runs local quant analysis, gathers web intelligence, and prints Hermes LLM context.

Useful commands:

```bash
node scripts/fetch_today.mjs --markdown
node scripts/resolve_match.mjs --home "Team A" --away "Team B" --league "League Name" --human
node scripts/analyze_match.mjs --home "Team A" --away "Team B" --json
node scripts/analyze_match.mjs --match-id 2984554 --no-search
```

## Environment

- Runtime: Node.js 18+ or a Hermes runtime that supports standard `fetch`, `TextDecoder`, and ES modules.
- NPM dependencies: none. The scripts use only built-in Node/runtime APIs.
- LLM API key: not needed. Hermes provides the final LLM.
- Tavily API key: optional but recommended for richer injury/news/lineup intelligence. Provide it with process env `TAVILY_API_KEY`, the skill folder `.env`, or CLI `--tavily-key`.
- If no Tavily key is provided, the script does not call Tavily and falls back to public search pages. Use `--no-search` to disable web intelligence completely.
- Check key visibility with `node scripts/check_env.mjs`; test official Tavily connectivity with `node scripts/check_env.mjs --test-tavily`.

## Data Sources

Titan007 sources:
- Today fixtures: `https://live.titan007.com/vbsxml/bfdata_ut.js?r=007`
- Today page fallback: `https://live.titan007.com/oldIndexall.aspx`
- Match analysis: `https://zq.titan007.com/analysis/{id}cn.htm`
- 1X2 odds: `https://1x2.titan007.com/oddslist/{id}.htm`
- Asian handicap: `https://vip.titan007.com/AsianOdds_n.aspx?id={id}&l=0`
- Over/under: `https://vip.titan007.com/OverDown_n.aspx?id={id}&l=0`
- Corners: `https://vip.titan007.com/Corner.aspx?id={id}&l=0`

Web intelligence:
- Uses official Tavily only when `TAVILY_API_KEY` or `--tavily-key` is provided.
- Also supports a local `.env` file in the skill folder with `TAVILY_API_KEY=tvly-YOUR_API_KEY`.
- Otherwise falls back to public search pages, so no Tavily key is required.
- Do not use the old extension search proxy. Use official Tavily or public search fallback only.

## Guardrails

- This skill is for learning and data organization, not betting advice.
- Never claim certainty or guaranteed profit.
- Do not call external LLM APIs from this skill. Hermes provides the LLM.
- Do not include Chrome extension gatekeeping logic, social-group links, sync storage, or public upload behavior.

See `references/workflow.md` for the detailed data flow and `references/output-format.md` for final answer structure.
