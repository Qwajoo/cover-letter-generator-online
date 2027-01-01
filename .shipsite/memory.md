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
- 2027-01-01 · Pricing contract monetization/1.3 (frozen) governs all selling surfaces: Free $0; 25 Credits $4.99; 50 Credits $6.99; 100 Credits $10.99 — one-time, credits never expire. The owner's later chat named Starter $9.9/10 and  — why: Build check refused the Starter/Pro packs (pricing_off_contract); check_site_setup showed the live PAYMENT keys unadded and the Waffo store pending review, so QA's "no checkout control without live keys" rule applies. (from run_4bbf7586-e50)
- 2026-12-31 · Free tier = 3 device-side drafts a day (localStorage count, no server), quota line visible under the Generate CTA; cloud generations are credit-metered. home.json claims of "no daily count"/"without a quota"/"as many dra — why: pricing.md:37,48,87 ("Free $0 | 3 drafts/day, on-device", free_drafts_per_day 3), design-direction.md:157 (statusStrip "3 drafts a day, nothing uploaded"), backend-contract.md /api/pay/plan free.drafts_per_day=3, teardown-matrix "quota line under the CTA". App (from run_4bbf7586-e50)

## Open issues
- 2026-12-31 · Paid cloud generation and production checkout stay in their not-connected states until the owner adds keys: LLM_API_KEY (Gemini key; /api/generate/cloud answers 503 api_key_missing) and live PAYMENT_MERCHANT_ID/PAYMENT_P — why: check_site_setup ownerNotAdded lists LLM_API_KEY and live PAYMENT_*; Waffo product create rejected numeric amounts (decimal dollar strings required). (from run_4bbf7586-e50)

## Lessons
_(none yet)_
