import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PolicyReading } from "./PolicyReading";
import type { NativeRouteProps } from "./registry";

export default function PrivacyPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PolicyReading content={content} config={config} />
      </main>
      <SiteFooter />
    </>
  );
}
