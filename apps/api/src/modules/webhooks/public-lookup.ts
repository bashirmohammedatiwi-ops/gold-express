/**
 * اسم سيرفر التاجر إلى عنوانه، ويُقبل إذا كان على الإنترنت وحدها.
 * Resolver لا dns.lookup: ذاك يعمل اثنان منه معاً فقط ولا يقف عند مهلة، فيوقف خادم أسماء لا يجيب
 * إشعارات بقية التجار. وهذا يسأل كل الأسماء معاً بمهلته، ولا يقرأ أسماء أجهزتنا من hosts.
 */
import { Resolver } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";

const ASK_MS = 2000;
const TRIES = 2;

const OURS = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  OURS.addSubnet(net, bits, "ipv4");
}
/** العناوين العامة في الإصدار السادس كلها هنا، وفيها ما يحمل عنواناً من الرابع أو للأمثلة */
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet("2000::", 3, "ipv6");
const HIDDEN_V6 = new BlockList();
HIDDEN_V6.addSubnet("2001::", 23, "ipv6");
HIDDEN_V6.addSubnet("2001:db8::", 32, "ipv6");
HIDDEN_V6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !OURS.check(address, "ipv4");
  if (family === 6) return PUBLIC_V6.check(address, "ipv6") && !HIDDEN_V6.check(address, "ipv6");
  return false;
}

export class NotPublicError extends Error {}

export const createResolver = (servers?: readonly string[]): Resolver => {
  const resolver = new Resolver({ timeout: ASK_MS, tries: TRIES });
  if (servers) resolver.setServers(servers);
  return resolver;
};

/** الإصدار الرابع أولاً، فأغلب الخوادم عليه، وبعضها لا يجيب عن السادس أبداً */
async function addressesOf(resolver: Resolver, hostname: string): Promise<string[]> {
  try {
    return await resolver.resolve4(hostname);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENODATA") throw error;
    return resolver.resolve6(hostname);
  }
}

export const lookupBy =
  (resolver: Resolver): LookupFunction =>
  (hostname, options, callback) => {
    addressesOf(resolver, hostname).then(
      (found) => {
        const [first] = found;
        if (first === undefined || !found.every(isPublicAddress)) {
          return callback(new NotPublicError(), "", 4);
        }
        if (!options.all) return callback(null, first, isIP(first));
        callback(
          null,
          found.map((address) => ({ address, family: isIP(address) })),
        );
      },
      (error) => callback(error, "", 4),
    );
  };

export const publicLookup = lookupBy(createResolver());
