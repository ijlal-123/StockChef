# AI Waste Managment Plan

## Summary
This v2 plan adds a lightweight Waste Assistant on top of the v1 waste management module. The assistant should help managers understand waste risk, choose prevention actions, and connect waste trends with demand forecasting. It must remain advisory: it should not create discounts, deals, waste records, inventory changes, or database mutations without staff review.

## Recommended Agent Use Cases
- Daily Waste Brief: summarize expired, expires-today, near-expiry, and watchlist items with estimated at-risk value.
- Promotion Planner: suggest discount or bundle drafts for low-demand near-expiry items.
- Waste Cause Analyzer: identify repeated waste patterns by product, category, reason, day, or batch.
- Stock Planning Assistant: compare waste history with sales forecasts and suggest reorder caution for repeatedly wasted items.
- Manager Q&A: answer simple operational questions such as "What should I discount today?" or "Which item caused the highest waste loss this month?"

## Implementation Approach
- Start with a rule-based assistant using deterministic scoring and explainable recommendations.
- Use structured inputs from products, batches, expiry risk summaries, waste records, recent sales, and saved prediction results.
- Produce structured outputs with title, reason, urgency, affected products/batches, suggested action, expected benefit, and confidence.
- Add an optional LLM later only for rewriting structured analytics into natural-language explanations.
- Keep calculations rule-based and verifiable even if an LLM is added.

## Safety Rules
- The assistant is advisory only.
- Staff must approve every discount, deal, waste record, or inventory change.
- Recommendations must cite the product, batch, expiry date, waste reason, or sales signal used.
- If data is missing, the assistant must lower confidence and say that the recommendation is based on limited data.
- AI-generated text must be clearly labeled if an LLM is used.
- The assistant must never fabricate sales, expiry, inventory, or waste facts.

## UI Plan
- Add a Waste Assistant panel in Inventory or Reports.
- Show a daily brief, top three urgent actions, promotion ideas, waste pattern insights, and reorder caution notes.
- Provide action buttons that open existing reviewed workflows:
  - Draft Discount
  - Draft Deal
  - Record Waste
  - View Product
- Keep a full chat interface optional; a structured recommendation panel is safer and easier for v2.

## Test Plan
- Verify expired items recommend waste review/removal.
- Verify near-expiry low-demand items recommend discount or deal drafts.
- Verify near-expiry high-demand items recommend FEFO/use-first instead of discounting.
- Verify repeated waste recommends reorder caution.
- Verify missing sales or forecast data lowers confidence.
- Verify recommendations never mutate records automatically.
