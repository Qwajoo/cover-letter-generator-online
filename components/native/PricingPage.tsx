// The pricing page: the packs first (what a credit buys, what it costs,
// that it is one-time and never expires), then the comparison table, then
// the answers. Prices are the contract's; checkout is not open yet, so each
// paid card's action is its real checkout entry point in its pending state —
// pressing it reaches that tier's /api/pay/checkout, which answers a
// plain-language page until the store opens.

import { Cards, Faq, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { paragraphsOf, rich } from "./rich";
import { uiStringsFor } from "@/lib/ui-strings";

/** Item index → tier id; the three packs are fixed by the selling contract. */
const PLAN_IDS = ["free", "pack-25", "pack-50", "pack-100"];

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="ss-hero">
          <div className="clgo-container">
            <h1>{content.h1}</h1>
            <p className="ss-hero-intro">{rich(content.heroText)}</p>
            <div className="hero-ctas">
              {content.ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "ss-primary" : "hero-quiet"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </div>
          </div>
        </div>

        {content.sections.map((section, index) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={rich(section.body)}
            band={index % 2 === 1}
          >
            {section.id === "plans" && section.items ? (
              <div className="plans-grid">
                {section.items.map((item, itemIndex) => (
                  <article
                    key={item.title}
                    className={itemIndex === 2 ? "plan-card is-featured" : "plan-card"}
                  >
                    <h3>{item.title}</h3>
                    {paragraphsOf(item.body, item.title)}
                    {itemIndex === 0 && content.ctas[0] ? (
                      <div className="plan-action">
                        <a className="plan-cta plan-cta-free" href={content.ctas[0].href}>
                          {content.ctas[0].label}
                        </a>
                      </div>
                    ) : null}
                    {itemIndex > 0 ? (
                      <div className="plan-action">
                        <a
                          className="plan-cta"
                          href={`/api/pay/checkout?plan=${PLAN_IDS[itemIndex]}`}
                          data-shipsite-checkout
                          data-product={PLAN_IDS[itemIndex]}
                          rel="nofollow"
                        >
                          {t.planBuyLabel}
                        </a>
                        <p className="plan-note">{t.planSoonChip}</p>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}

            {section.table ? (
              <>
                <div className="ss-scroll">
                  <table>
                    {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        <th scope="col" />
                        {section.table.columns.map((column) => (
                          <th scope="col" key={column}>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row.cells[0]}>
                          <th scope="row">{row.cells[0]}</th>
                          {row.cells.slice(1).map((cell, cellIndex) => (
                            <td key={cellIndex}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {section.table.lastCheckedAt ? (
                  <p className="table-checked">
                    {t.checkedLabel} {section.table.lastCheckedAt}
                  </p>
                ) : null}
              </>
            ) : null}

            {section.id !== "plans" && section.items ? (
              <Cards>
                {section.items.map((item) => (
                  <div className="ss-card" key={item.title}>
                    <h3>{item.title}</h3>
                    {paragraphsOf(item.body, item.title)}
                  </div>
                ))}
              </Cards>
            ) : null}
          </Section>
        ))}

        {content.faq ? (
          <Section title={t.faqHeading}>
            <Faq
              items={content.faq.map((entry) => ({
                question: entry.question,
                answer: rich(entry.answer),
              }))}
            />
          </Section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
