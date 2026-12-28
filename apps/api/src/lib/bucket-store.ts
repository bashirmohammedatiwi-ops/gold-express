/** ملفاتنا في مخزن خارجي يفهم S3، مثل Cloudflare R2. المخزن مغلق، وكل قراءة تمر من السيرفر بصلاحيتها */
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import type { FileStore } from "./file-store.ts";

const WAIT_MS = 15_000;
/** يعيد ما رده المخزن بخطأ عنده أو لكثرة الطلبات. اسم الملف نفسه، فالإعادة لا تكرره */
const RETRIES = 3;

interface Bucket {
  /** عنوان المخزن ومعه المجلد داخله */
  url: string;
  region: string;
  keyId: string;
  key: string;
}

export class BucketStore implements FileStore {
  readonly #url: string;
  readonly #client: AwsClient;

  constructor({ url, region, keyId, key }: Bucket) {
    this.#url = url;
    this.#client = new AwsClient({
      ...{ accessKeyId: keyId, secretAccessKey: key },
      ...{ service: "s3", region, retries: RETRIES },
    });
  }

  async save(bytes: Buffer): Promise<string> {
    const key = randomUUID();
    await this.#ask("PUT", key, bytes);
    return key;
  }

  async read(key: string): Promise<Buffer> {
    const answer = await this.#ask("GET", key);
    return Buffer.from(await answer.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    await this.#ask("DELETE", key);
  }

  async #ask(method: string, key: string, body?: Buffer): Promise<Response> {
    const answer = await this.#client.fetch(`${this.#url}/${key}`, {
      method,
      signal: AbortSignal.timeout(WAIT_MS),
      ...(body && { body: new Uint8Array(body) }),
    });
    const isGone = method === "DELETE" && answer.status === 404;
    if (answer.ok || isGone) return answer;
    // جواب المخزن فيه رمز الخطأ واسم الملف، ولا سر فيه
    const why = (await answer.text()).slice(0, 300);
    throw new Error(`the bucket answered ${answer.status} to ${method} ${key}: ${why}`);
  }
}
