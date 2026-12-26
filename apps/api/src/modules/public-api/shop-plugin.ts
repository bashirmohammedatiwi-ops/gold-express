/**
 * إضافة ووكومرس كما تُنزَّل من هنا. يُكتب فيها عنوان هذا السيرفر، فلا يكتبه صاحب المتجر،
 * ومنه تسأل بعدها عن نسخها الجديدة.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { strToU8, zip } from "fflate";
import type { App } from "../../http/module.ts";

const NAME = "dahab-express";
const FOLDER = new URL(`../../../../../integrations/woocommerce/${NAME}/`, import.meta.url);
const SOURCE_SERVER = "http://localhost:3000";

export interface ShopPlugin {
  file: Buffer;
  version: string;
  /** أقل ما تعمل عليه */
  wordpress: string;
  php: string;
}

export async function buildPlugin(origin: string): Promise<ShopPlugin> {
  const entries = await readdir(FOLDER, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name));
  const files = await Promise.all(
    paths.map(async (path) => {
      const text = (await readFile(path, "utf8")).replaceAll(SOURCE_SERVER, origin);
      return [`${NAME}/${path.slice(FOLDER.pathname.length)}`, strToU8(text)] as const;
    }),
  );
  const head = await readFile(new URL(`${NAME}.php`, FOLDER), "utf8");
  return {
    file: await zipped(Object.fromEntries(files)),
    version: headerOf(head, "Version"),
    wordpress: headerOf(head, "Requires at least"),
    php: headerOf(head, "Requires PHP"),
  };
}

const zipped = (files: Record<string, Uint8Array>): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    zip(files, (error, data) => (error ? reject(error) : resolve(Buffer.from(data))));
  });

function headerOf(head: string, name: string): string {
  const [, value] = new RegExp(`^ \\* ${name}: (.+)$`, "m").exec(head) ?? [];
  if (!value) throw new Error(`رأس إضافة ووكومرس بلا ${name}`);
  return value;
}

export function pluginRoutes(v1: App, origin: string): void {
  let built: Promise<ShopPlugin> | undefined;
  /** لا تتغير إلا مع نسخة جديدة من السيرفر */
  const plugin = () => {
    built ??= buildPlugin(origin);
    return built;
  };
  const schema = { hide: true };
  v1.get(`/woocommerce/${NAME}.zip`, { schema }, async (_request, reply) =>
    reply
      .type("application/zip")
      .header("Content-Disposition", `attachment; filename="${NAME}.zip"`)
      .send((await plugin()).file),
  );
  /** بالأسماء التي يفهمها ووردبريس */
  v1.get("/woocommerce/latest.json", { schema }, async () => {
    const { version, wordpress, php } = await plugin();
    return {
      ...{ slug: NAME, version, requires: wordpress, requires_php: php },
      url: `${origin}/developers`,
      package: `${origin}/v1/woocommerce/${NAME}.zip`,
    };
  });
}
