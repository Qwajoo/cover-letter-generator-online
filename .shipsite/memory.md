# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2027-01-01 · Binding pricing/site facts for Cover Letter Generator Online: Free on-device drafts have no sign-in and no daily count; packs are 25 credits $4.99 once and 100 credits $9.99 once (no 50-credit pack, no subscription, clou — why: Site Facts and PRD pricing contract override older memory entries citing 3 drafts/day and $6.99/$10.99 packs; render_draft measured stacked panes and 453px phone header overflow. (from run_56fb3440-4db-design)
- 2027-01-01 · Pricing contract monetization/1.3 (frozen) governs all selling surfaces: Free $0; 25 Credits $4.99; 50 Credits $6.99; 100 Credits $10.99 — one-time, credits never expire. The owner's later chat named Starter $9.9/10 and  — why: Build check refused the Starter/Pro packs (pricing_off_contract); check_site_setup showed the live PAYMENT keys unadded and the Waffo store pending review, so QA's "no checkout control without live keys" rule applies. (from run_4bbf7586-e50)
- 2026-12-31 · Free tier = 3 device-side drafts a day (localStorage count, no server), quota line visible under the Generate CTA; cloud generations are credit-metered. home.json claims of "no daily count"/"without a quota"/"as many dra — why: pricing.md:37,48,87 ("Free $0 | 3 drafts/day, on-device", free_drafts_per_day 3), design-direction.md:157 (statusStrip "3 drafts a day, nothing uploaded"), backend-contract.md /api/pay/plan free.drafts_per_day=3, teardown-matrix "quota line under the CTA". App (from run_4bbf7586-e50)

## Open issues
- 2027-01-01 · QA keeps finding: commerce:site-payment-redirect: Preview /api/pay/status reports keysBound=false. Trace worker.mjs and imports to /api/pay/checkout and /api/pay/status. Both must use Waffo with PAYMENT_TEST_MERCHANT_ID  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_415a3853-a55-infra-qa)
- 2027-01-01 · 预览环境对 ver_4bbf7586-e50 的首页持续返回 404（版本标记缺失），QA 检查连续 5 次（含 qa_probe_infra_repeated）均因 preview_not_propagated 失败；构建和构建检查在同一版本上成功，属平台预览传播的确定性故障，非站点代码问题。已报平台团队（当日报障已达 3 次上限）。 — why: 后续跟进时避免把预览 404 误判为站点缺陷而重写或改代码；修复后应先核对预览版本标记再重跑检查。 (from dijiang:turn_987d9411ddba49088c7f)
- 2026-12-31 · Paid cloud generation and production checkout stay in their not-connected states until the owner adds keys: LLM_API_KEY (Gemini key; /api/generate/cloud answers 503 api_key_missing) and live PAYMENT_MERCHANT_ID/PAYMENT_P — why: check_site_setup ownerNotAdded lists LLM_API_KEY and live PAYMENT_*; Waffo product create rejected numeric amounts (decimal dollar strings required). (from run_4bbf7586-e50)

## Lessons
- 2027-01-01 · Use the primary phrase in worked examples where it clarifies what the tool did; keep the phrase share at 1–3% of visible body prose without repeating it within a sentence. — why: QA sent it back on / (from copy agent)
- 2027-01-01 · Keep the full input, output and verification details when revising examples so keyword edits don’t shorten the page below its body-copy minimum. — why: QA sent it back on / (from copy agent)
