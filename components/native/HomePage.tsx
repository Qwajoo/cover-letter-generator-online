// The home page: the comp's first screen (forest workbench band, the tool,
// the quiet status strip) with the approved sections under it, each composed
// for its own job. The free tool is the first screen on both widths.

import { Cards, Closing, Faq, Points, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import type { PageSection } from "@/lib/content";
import type { PaywallOffer } from "@/components/Paywall";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import CoverLetterTool from "./CoverLetterTool";
import { paragraphsOf, rich } from "./rich";
import { uiStringsFor } from "@/lib/ui-strings";

// The entry offer from the pricing contract: the cheapest pack, straight to
// its checkout. Funnel tag data-shipsite-offer, tier id data-product.
const ENTRY_OFFER: PaywallOffer = {
  id: "home-kit",
  tierId: "pack-25",
  button: "Get 25 Credits — $4.99",
  terms: "One-time · credits never expire",
  href: "/api/pay/checkout?plan=pack-25",
};

const findSection = (sections: PageSection[], id: string) =>
  sections.find((section) => section.id === id);

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const tool = findSection(content.sections, "tool");
  const how = findSection(content.sections, "how-it-works");
  const examples = findSection(content.sections, "worked-examples");
  const freePaid = findSection(content.sections, "free-vs-paid");
  const limits = findSection(content.sections, "limitations");
  const faqSection = findSection(content.sections, "faq");
  const closing = findSection(content.sections, "closing");
  const verifyItem = examples?.items?.find((item) => item.title === "Checking the output");
  const exampleCards = (examples?.items ?? []).filter((item) => item.title !== verifyItem?.title);

  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="ss-hero">
          <div className="clgo-container">
            <h1>{content.h1}</h1>
            <section id="tool" aria-label={tool?.title ?? undefined}>
              <CoverLetterTool strings={t} offer={ENTRY_OFFER} lang={config.language} />
            </section>
            <div className="ss-hero-intro">{rich(content.heroText)}</div>
            <div className="hero-ctas">
              {content.ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "ss-primary" : "hero-quiet"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </div>

          </div>
        </div>
        <div className="ss-status-strip">
          <div className="ss-status-inner">
            {t.statusStripFacts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </div>
        </div>

        {content.sections.map((section) => (
          <div key={section.id} className="editorial-section">
        {section === tool ? <Section title={tool.title} lead={rich(tool.body)} /> : null}

        {section === how ? (
          <Section id={how.id} title={how.title} lead={rich(how.body)}>
            <Points
              ordered
              items={(how.steps ?? []).map((step) => ({ title: step.title, text: rich(step.body) }))}
            />
          </Section>
        ) : null}

        {section === examples ? (
          <Section id={examples.id} title={examples.title} lead={rich(examples.body)}>
            <div className="split-rail">
              <Cards>
                {exampleCards.map((item) => (
                  <div className="ss-card" key={item.title}>
                    <h3>{item.title}</h3>
                    {paragraphsOf(item.body, item.title)}
                  </div>
                ))}
              </Cards>
              {verifyItem ? (
                <aside className="verify-card" aria-label={verifyItem.title}>
                  <h3>{verifyItem.title}</h3>
                  {paragraphsOf(verifyItem.body, "verify")}
                </aside>
              ) : null}
            </div>
          </Section>
        ) : null}

        {section === freePaid ? (
          <Section id={freePaid.id} title={freePaid.title} lead={rich(freePaid.body)}>
            {freePaid.table ? (
              <>
                <div className="ss-scroll">
                  <table>
                    {freePaid.table.caption ? <caption>{freePaid.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        <th scope="col" />
                        {freePaid.table.columns.map((column) => (
                          <th scope="col" key={column}>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {freePaid.table.rows.map((row) => (
                        <tr key={row.cells[0]}>
                          <th scope="row">{row.cells[0]}</th>
                          {row.cells.slice(1).map((cell, index) => (
                            <td key={index}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            <Cards>
              {(freePaid.items ?? []).map((item) => (
                <div className="ss-card" key={item.title}>
                  <h3>{item.title}</h3>
                  {paragraphsOf(item.body, item.title)}
                </div>
              ))}
            </Cards>
          </Section>
        ) : null}

        {section === limits ? (
          <Section id={limits.id} title={limits.title} lead={rich(limits.body)}>
            <Points
              items={(limits.items ?? []).map((item) => ({ title: item.title, text: rich(item.body) }))}
            />
          </Section>
        ) : null}

        {section === faqSection && content.faq ? (
          <Section id={faqSection.id} title={faqSection.title} lead={rich(faqSection.body)}>
            <Faq
              items={(content.faq ?? []).map((entry) => ({
                question: entry.question,
                answer: rich(entry.answer),
              }))}
            />
          </Section>
        ) : null}

        {section === closing ? (
          <Closing id={closing.id}
            title={closing.title}
            line={rich(closing.body)}
            action={
              <a className="ss-primary" href="#tool">
                {t.generate}
              </a>
            }
          />
        ) : null}
          </div>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
