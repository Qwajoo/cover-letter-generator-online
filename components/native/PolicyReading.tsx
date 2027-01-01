import type { ReactNode } from "react";
import type { PageContent, SiteConfig } from "@/lib/content";
import { Section } from "@/components/Layout";
import { rich } from "./rich";
import { uiStringsFor } from "@/lib/ui-strings";

// The shared reading layout for the policy pages (privacy, terms, cookies,
// refund): a forest band that names the document, then one reading column
// with an "on this page" anchor list when the document is long enough.

export function PolicyReading({
  content,
  config,
  children,
}: {
  content: PageContent;
  config: SiteConfig;
  children?: ReactNode;
}) {
  const t = uiStringsFor(config.language);
  const toc = content.sections.length >= 3;
  return (
    <>
      <header className="doc-hero">
        <div className="clgo-container">
          <p className="doc-eyebrow">{config.brandName}</p>
          <h1>{content.h1}</h1>
          <div className="doc-hero-lead">{rich(content.heroText)}</div>
        </div>
      </header>
      <div className="doc-body">
        {toc ? (
          <nav className="doc-toc" aria-label={t.onThisPage}>
            <strong>{t.onThisPage}</strong>
            <ol>
              {content.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={rich(section.body)}>
            {(section.items ?? []).map((item) => (
              <div className="doc-item" key={item.title}>
                <h3>{item.title}</h3>
                <div>{rich(item.body)}</div>
              </div>
            ))}
          </Section>
        ))}
        {children}
        {content.ctas.length > 0 ? (
          <p className="doc-final">
            {content.ctas.map((cta) => (
              <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary doc-quiet"} href={cta.href}>
                {cta.label}
              </a>
            ))}
          </p>
        ) : null}
      </div>
    </>
  );
}
