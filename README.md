# Football Predictor Hermes Skill

基于原 Chrome 扩展项目改编的 Hermes Skill。用户可以直接输入中文队名，例如“专业分析美国和巴拉圭”，Skill 会先从 Titan007/球探网今日赛事数据中匹配比赛 ID，再采集盘口、战绩和公开情报，生成给 Hermes 统一 LLM 使用的分析上下文。

> 仅用于学习、数据整理和娱乐研究，不构成任何投注建议。

## 功能

- 中文队名匹配 Titan007 比赛 ID。
- 采集 Titan007 今日赛事、赛前分析、亚盘、大小球、角球、胜平负赔率。
- 本地量化建模，生成可给 LLM 交叉参考的盘口结论。
- 可选接入 Tavily 官方搜索，补充伤停、阵容、新闻和球队近况。
- 不需要 OpenAI、DeepSeek、Claude 等单独模型 API Key，最终分析交给 Hermes。

## 环境要求

- Node.js 18+。
- 不需要 `npm install`。
- Hermes 需要能运行 `.mjs` 脚本，并支持标准 `fetch`、`TextDecoder`。

## Tavily 配置

Tavily 用来补充外部情报，例如伤停、阵容、新闻、赛程密集程度。它不是采集 Titan007 的必需项，但建议配置，否则外部情报会退化到公开搜索 fallback。

### 方式一：环境变量

```bash
export TAVILY_API_KEY='tvly-YOUR_API_KEY'
node scripts/check_env.mjs
```

### 方式二：Skill 目录 `.env`

```bash
cd football-predictor
cp .env.example .env
nano .env
node scripts/check_env.mjs
```

`.env` 内容：

```bash
TAVILY_API_KEY=tvly-YOUR_API_KEY
```

不要把 `.env` 上传到 GitHub。仓库已包含 `.gitignore`，只保留 `.env.example`。

### 验证 Tavily 是否生效

```bash
node scripts/check_env.mjs --test-tavily
```

正常时会看到：

```json
{
  "tavily": {
    "present": true,
    "test": {
      "ok": true,
      "status": 200
    }
  }
}
```

运行分析时也可以看 JSON 输出：

```bash
node scripts/analyze_match.mjs --home "美国" --away "巴拉圭" --league "世界杯" --json
```

如果 Tavily 生效，应出现：

```json
"searchConfig": {
  "tavilyKeyPresent": true
},
"intel": {
  "source": "tavily"
}
```

## 使用

按中文队名分析：

```bash
node scripts/analyze_match.mjs --home "美国" --away "巴拉圭" --league "世界杯"
```

已知 Titan007 比赛 ID：

```bash
node scripts/analyze_match.mjs --match-id 2906706
```

只用 Titan007 和本地量化，不做外部搜索：

```bash
node scripts/analyze_match.mjs --home "美国" --away "巴拉圭" --league "世界杯" --no-search
```

## Hermes 路由建议

Skill 名称是：

```yaml
name: football-predictor
```

适合这样的用户请求：

- “专业分析美国和巴拉圭”
- “用 football-predictor 分析 A 队和 B 队”
- “去 Titan007/球探网拉盘分析这场比赛”

如果你还有另一个世界杯娱乐预测 Skill，建议在那个 Skill 的 `description` 中排除专业 A-vs-B 盘口分析，并指向 `football-predictor`。

## 数据来源

- 今日赛事：`https://live.titan007.com/vbsxml/bfdata_ut.js?r=007`
- 赛前分析：`https://zq.titan007.com/analysis/{id}cn.htm`
- 胜平负：`https://1x2.titan007.com/oddslist/{id}.htm`
- 亚盘：`https://vip.titan007.com/AsianOdds_n.aspx?id={id}&l=0`
- 大小球：`https://vip.titan007.com/OverDown_n.aspx?id={id}&l=0`
- 角球：`https://vip.titan007.com/Corner.aspx?id={id}&l=0`
- 外部情报：官方 Tavily Search API，或公开搜索 fallback。
