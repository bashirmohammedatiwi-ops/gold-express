/** يرسم قالب Typst إلى PDF. تمر البيانات كنص JSON، فلا يُفهم شيء منها أمراً في القالب */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";

const fonts = fileURLToPath(
  new URL(".", import.meta.resolve("@expo-google-fonts/ibm-plex-sans-arabic")),
);

export function compileTypst(template: URL, data: unknown): Buffer {
  const mainFilePath = fileURLToPath(template);
  const compiler = NodeCompiler.create({
    workspace: dirname(mainFilePath),
    fontArgs: [{ fontPaths: [`${fonts}400Regular`, `${fonts}700Bold`] }],
  });
  return compiler.pdf({ mainFilePath, inputs: { data: JSON.stringify(data) } }, { pdfTags: false });
}
