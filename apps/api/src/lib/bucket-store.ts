/** ملفاتنا في مخزن خارجي يفهم S3، مثل Cloudflare R2. المخزن مغلق، وكل قراءة تمر من السيرفر بصلاحيتها */
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { AppError } from "./errors.ts";
import type { FileStore } from "./file-store.ts";

const WAIT_MS = 15_000;
/** يعيد ما رده المخزن بخطأ عنده أو لكثرة الطلبات. اسم الملف نفسه، فالإعادة لا تكرره */
const RETRIES = 3;

/** عطل عند شركة التخزين، ولا يقف به شيء غير الصور والملفات. سببه في السجل */
function storeDown(cause: unknown): AppError {
  const message = "مخزن الصور والملفات لا يجيب الآن، وباقي النظام يعمل. أعد المحاولة بعد دقائق";
  return Object.assign(new AppError(503, "store_down", message), { cause });
}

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
    const url = `${this.#url}/${key}`;
    const signal = AbortSignal.timeout(WAIT_MS);
    const answer = await this.#client
      .fetch(url, { method, signal, ...(body && { body: new Uint8Array(body) }) })
      .catch((error) => {
        throw storeDown(error);
      });
    const isMissing = answer.status === 404;
    if (answer.ok || (isMissing && method === "DELETE")) return answer;
    // جواب المخزن فيه رمز الخطأ واسم الملف، ولا سر فيه
    const why = (await answer.text()).slice(0, 300);
    const error = new Error(`the bucket answered ${answer.status} to ${method} ${key}: ${why}`);
    // ملف ضاع وحده عطل عندنا، وإعادة المحاولة لا ترجعه
    throw isMissing && method === "GET" ? error : storeDown(error);
  }
}
