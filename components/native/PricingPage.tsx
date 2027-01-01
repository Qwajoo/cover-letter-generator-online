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

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="ss-hero">
          <div className="clgo-container">
            <h1>{content.h1}</h1>
            <div className="ss-hero-intro">{rich(content.heroText)}</div>
            <p className="availability">{t.planSoonChip}</p>
            <a href="/#tool" className="hero-quiet">{t.generate}</a>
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
            {section.id === "faq" && content.faq && <Faq items={content.faq.map(entry => ({question: entry.question, answer: rich(entry.answer)}))} />}
            {section.id === "plans" && section.items ? (
              <div className="plans-grid">
                {section.items.map((item, itemIndex) => (
                  <article
                    key={item.title}
                    className={itemIndex === 1 ? "plan-card is-featured" : "plan-card"}
                  >
                    <h3>{item.title}</h3>
                    <strong className="pack-price">{item.body.split(" once.")[0]}</strong>
                    {paragraphsOf(item.body, item.title)}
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

      </main>
      <SiteFooter />
    </>
  );
}
