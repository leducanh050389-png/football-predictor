# Output Format

When using the generated `llmPrompt`, answer in Chinese with these sections:

1. 数据质量
   - Say which Titan007 sources were available.
   - Mention missing odds, missing team stats, or failed web intelligence.

2. 盘口摘要
   - Summarize 1X2, Asian handicap, over/under, and corner line when present.
   - Keep raw numbers visible.

3. 本地量化结论
   - Explain the de-margin probability, odds movement, Poisson model, and value signals only when the script produced them.

4. 外部情报
   - Summarize injuries, lineup, schedule congestion, motivation, and news from web intelligence.
   - Cite URLs that were provided by the script.

5. 综合判断
   - Give separate views for win/draw/loss, Asian handicap, over/under, and corners.
   - Include confidence from 0 to 100.
   - Include the strongest contrary evidence.

6. 风险声明
   - No guaranteed result.
   - No staking instruction unless the user explicitly asks for bankroll modeling.
