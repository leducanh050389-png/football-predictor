# Environment

## Required

- Node.js 18+ or a Hermes runtime with:
  - ES modules (`.mjs`)
  - standard `fetch`
  - `TextDecoder`

No npm package installation is required.

## Optional

- `TAVILY_API_KEY`: only needed if you want official Tavily search.

If `TAVILY_API_KEY` is not set, the skill does not call Tavily and uses public search fallback. If you want to disable web search entirely, run:

```bash
node scripts/analyze_match.mjs --home "加拿大" --away "波黑" --no-search
```

## Tavily Setup

Option 1: process environment variable.

```bash
export TAVILY_API_KEY='tvly-YOUR_API_KEY'
node scripts/check_env.mjs
```

Option 2: local `.env` file in the skill folder.

```bash
cd football-predictor
cp .env.example .env
nano .env
node scripts/check_env.mjs
```

The `.env` file should contain:

```bash
TAVILY_API_KEY=tvly-YOUR_API_KEY
```

Do not upload `.env` to GitHub. This repository includes `.gitignore` rules for `.env` and `.env.*`, while keeping `.env.example`.

To test that the official Tavily endpoint is reachable:

```bash
node scripts/check_env.mjs --test-tavily
```

The check script masks the key and never prints the full secret.

## Not Needed

- OpenAI API key
- DeepSeek API key
- Anthropic API key
- Chrome extension environment
- Browser storage or extension permissions

Hermes should provide the final LLM call. This skill only prepares match data, local quant output, and LLM context.
