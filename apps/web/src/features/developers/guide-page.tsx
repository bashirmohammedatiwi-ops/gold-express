import { apiGuide, type GuideBlock, type GuideLanguage } from "@dahab/shared";
import { ArrowUp } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { Panel, Table, textLink } from "@/components/ui";
import { CodeExamples } from "./code-examples";
import { DeveloperFrame } from "./developer-frame";

const WORDS = {
  ar: {
    title: "دليل المبرمج",
    text: "اربط متجرك أو نظامك مع ذهب اكسبرس: أنشئ الشحنات وتابعها من عندك.",
    contents: "في هذا الدليل",
    forTools: "لأدواتك",
    asText: "الدليل نصاً لمساعدك الذكي",
    status: { href: "/developers/status", label: "حال الخدمة الآن" },
  },
  en: {
    title: "Developer guide",
    text: "Connect your store or system to Dahab Express: create and follow shipments from your side.",
    contents: "In this guide",
    forTools: "For your tools",
    asText: "This guide as text for your AI assistant",
    status: { href: "/developers/en/status", label: "API status now" },
  },
};

/** دليل الربط لمبرمج التاجر. مفتوحة بلا دخول، فلا شيء فيها يخص أحداً */
export async function GuidePage({ language }: { language: GuideLanguage }) {
  const origin = process.env.API_ORIGIN || (await siteOrigin());
  const sections = apiGuide(language, origin);
  const words = WORDS[language];
  return (
    <DeveloperFrame language={language} title={words.title} text={words.text}>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:px-7">
        {/* أطول من شاشة صغيرة، فتمشي وحدها حتى آخر روابطها */}
        <nav
          id="contents"
          aria-label={words.contents}
          className="scroll-mt-5 lg:sticky lg:top-5 lg:max-h-[calc(100dvh-2.5rem)] lg:self-start lg:overflow-y-auto"
        >
          <Links title={words.contents}>
            {sections.map(({ id, title }) => (
              <a key={id} href={`#${id}`} className={textLink}>
                {title}
              </a>
            ))}
          </Links>
          <Links title={words.forTools}>
            <a href={`${origin}/v1/openapi.json`} className={textLink}>
              OpenAPI
            </a>
            <a href={`${origin}/v1/guide.md?lang=${language}`} className={textLink}>
              {words.asText}
            </a>
            <Link href={words.status.href} className={textLink}>
              {words.status.label}
            </Link>
          </Links>
        </nav>
        <main className="flex min-w-0 flex-col gap-5">
          {sections.map(({ id, title, blocks }) => (
            <Panel key={id}>
              <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-5 py-4">
                <h2 id={`${id}-title`} className="px-5 pb-3 text-lg">
                  {title}
                </h2>
                <div className="flex flex-col gap-4">
                  {blocks.map((block, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: نص ثابت لا يتبدل ترتيبه
                    <Block key={index} block={block} language={language} />
                  ))}
                </div>
              </section>
            </Panel>
          ))}
        </main>
      </div>
      {/* الدليل على الهاتف ثلاثون شاشة، والمبرمج يقفز بين أقسامه */}
      <a
        href="#contents"
        className="on-blue sticky bottom-4 ms-4 inline-flex h-11 items-center gap-2 rounded-pill bg-brand px-4 font-bold text-white shadow-ticket lg:hidden"
      >
        <ArrowUp aria-hidden className="size-4.5" />
        {words.contents}
      </a>
    </DeveloperFrame>
  );
}

/** العنوان الذي فُتحت منه الصفحة. Caddy يكتب البروتوكول */
async function siteOrigin(): Promise<string> {
  const sent = await headers();
  return `${sent.get("x-forwarded-proto") ?? "http"}://${sent.get("host")}`;
}

function Links({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap gap-x-5 gap-y-2.5 lg:flex-col">
      <p className="w-full text-muted">{title}</p>
      {children}
    </div>
  );
}

function Block({ block, language }: { block: GuideBlock; language: GuideLanguage }) {
  switch (block.kind) {
    case "text":
      return (
        <p className="px-5">
          <Words text={block.text} />
        </p>
      );
    case "link":
      return (
        <p className="px-5">
          <a href={block.url} className={textLink}>
            {block.label}
          </a>
        </p>
      );
    case "list":
      return (
        <ul className="flex list-disc flex-col gap-2 ps-10 pe-5 marker:text-gold">
          {block.items.map((item) => (
            <li key={item}>
              <Words text={item} />
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <Table head={block.head}>
          {block.rows.map(([code, ...rest]) => (
            <tr key={code}>
              <td>
                <bdi dir="ltr" className="font-mono font-semibold wrap-anywhere">
                  {code}
                </bdi>
              </td>
              {rest.map((text) => (
                <td key={text}>
                  <Words text={text} />
                </td>
              ))}
            </tr>
          ))}
        </Table>
      );
    case "code":
      return <CodeExamples examples={block.examples} language={language} />;
  }
}

/** ما يُكتب في البرنامج يُقرأ من اليسار ولو كان وسط جملة عربية */
const LATIN = /([A-Za-z/{"][\x20-\x7e]*[A-Za-z0-9}"/…])/;
function Words({ text }: { text: string }) {
  return text.split(LATIN).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: نص ثابت لا يتبدل ترتيبه
      <bdi key={index} dir="ltr" className="wrap-anywhere">
        {part}
      </bdi>
    ),
  );
}
