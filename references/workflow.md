# Football Predictor Workflow

## Data Flow

1. User gives either:
   - `home` and `away` team names, optionally `league`; or
   - a known Titan007 `matchId`.
2. If no `matchId` is provided, run `scripts/resolve_match.mjs` to read Titan007's fixture data stream and match the teams against today's Titan007 fixture list.
3. Run `scripts/analyze_match.mjs` with the resolved `matchId`.
4. The script collects:
   - today fixtures from `https://live.titan007.com/vbsxml/bfdata_ut.js?r=007`;
   - pre-match analysis from `https://zq.titan007.com/analysis/{id}cn.htm`;
   - 1X2 odds from `https://1x2.titan007.com/oddslist/{id}.htm`;
   - Asian handicap from `https://vip.titan007.com/AsianOdds_n.aspx?id={id}&l=0`;
   - over/under from `https://vip.titan007.com/OverDown_n.aspx?id={id}&l=0`;
   - corner line from `https://vip.titan007.com/Corner.aspx?id={id}&l=0`.
5. The script runs local quant modeling with `scripts/lib/quant-engine.mjs`.
6. The script gathers public web intelligence:
   - uses official Tavily only when `TAVILY_API_KEY`, `.env`, or `--tavily-key` is provided;
   - otherwise falls back to public search pages, so Tavily is not required;
   - never uses the old extension search proxy.
7. The script returns `llmPrompt`. Submit that content to the host Hermes LLM. Do not ask the user for standalone model provider API keys.

## Team-Name Resolution

Use team names as the default path:

```bash
node scripts/analyze_match.mjs --home "阿根廷" --away "法国" --league "世界杯"
```

The resolver only searches Titan007's current fixture list. If the match is not today, the fixture list is empty, or multiple candidates have similar scores, ask the user to confirm the Titan007 `matchId`.

Use direct ID only as fallback:

```bash
node scripts/analyze_match.mjs --match-id 2984554
```

## Environment

- Node.js 18+ is enough.
- No `npm install` step is required.
- No separate LLM provider key is required.
- `TAVILY_API_KEY` is optional but recommended. Provide it as an exported environment variable, in the skill folder `.env`, or via `--tavily-key`.
- Without a Tavily key, the web-intelligence step uses public search fallback. To avoid any search network calls except Titan007, run `scripts/analyze_match.mjs` with `--no-search`.
- Check setup with `node scripts/check_env.mjs`; use `node scripts/check_env.mjs --test-tavily` to verify the official Tavily endpoint.

## Skill Routing

This skill is intentionally narrow but should handle professional analysis of a specific matchup such as "专业分析 A 队和 B 队". Use it when there is a specific A/B matchup that should be resolved through Titan007 data collection. For generic football reasoning without a specific matchup or data collection, use the user's other football analysis skill.

## Safety Notes

- The skill does not include Chrome extension UI code, gatekeeping code, social-group links, storage sync, or cloud upload functions.
- The skill does not call any LLM API directly.
- The only optional API key is Tavily search. It is read from the runtime environment or explicit CLI argument and sent only to `https://api.tavily.com/search`.
- Treat outputs as research and data organization, not betting advice.
