// The contact page: the form is the page's job, so it comes first, with the
// guidance sections under it. The form posts to the site's own Worker,
// which stores the message in D1 and reports honest states.

import { Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContactForm from "./ContactForm";
import { rich } from "./rich";
import { uiStringsFor } from "@/lib/ui-strings";

export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="ss-hero">
          <div className="clgo-container">
            <h1>{content.h1}</h1>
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

        <Section id="form" title={t.contactFormHeading}>
          <div className="contact-form-panel ss-card">
            <ContactForm
              words={{
                emailLabel: t.contactEmailLabel,
                emailPlaceholder: "you@example.com",
                messageLabel: t.contactMessageLabel,
                messagePlaceholder: "",
                submit: t.contactSubmit,
                sending: t.contactSending,
                ok: t.contactSent,
                error: t.contactError,
              }}
            />
          </div>
        </Section>

        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={rich(section.body)}>
            {section.items ? (
              <div>
                {section.items.map((item) => (
                  <div className="doc-item" key={item.title}>
                    <h3>{item.title}</h3>
                    <div>{rich(item.body)}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </Section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
