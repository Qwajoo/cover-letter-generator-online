"use client";

// The shared chrome: one skip link, one header row (brand, nav with
// aria-current, the account at the right end) and the footer's link groups.
// The words the chrome writes come from lib/ui-strings.ts by key; routes,
// groups and the footer note come from the page's config (lib/site-config by
// default). aria-current follows the real route via usePathname, so no page
// has to pass its own path.

import { usePathname } from "next/navigation";
import { siteConfig, type SiteConfig } from "@/lib/site-config";
import { Brand, Footer, Header } from "@/components/Layout";
import { AccountArea } from "@/components/AccountArea";
import { uiStringsFor } from "@/lib/ui-strings";

/** "/" and "/pricing/" both normalise so a route and its nav href compare equal. */
const routeOf = (href: string) => "/" + href.replace(/^\/+|\/+$/g, "");

export function SiteHeader({
  config = siteConfig,
  currentPath,
}: {
  config?: SiteConfig;
  locales?: unknown[];
  currentLocale?: string;
  currentPath?: string;
} = {}) {
  const pathname = usePathname() ?? currentPath ?? "/";
  const route = routeOf(pathname);
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">{t.skipToContent}</a>
      <Header
        brand={<Brand name={config.brandName} logo={config.brandLogo} />}
        links={config.nav.map((item) => (
          <a key={item.href} href={item.href} aria-current={route === routeOf(item.href) ? "page" : undefined}>
            {item.label}
          </a>
        ))}
        actions={<AccountArea />}
        menuLabel={t.menuOpen}
      />
    </>
  );
}

export function SiteFooter({ config = siteConfig }: { config?: SiteConfig } = {}) {
  return (
    <Footer smallprint={<span>© {config.brandName}. {config.footerNote}</span>}>
      {(config.footerGroups ?? []).map((group) => (
        <div key={group.title}>
          <strong>{group.title}</strong>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}
