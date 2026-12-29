import { MAX_FILE_BYTES, ok, type Refusal, type Result, refuse } from "@flux/core";

const MB = 1024 * 1024;
export const MAX_JSON_BYTES = Math.ceil(MAX_FILE_BYTES / 3) * 4 + MB;

export const MAX_FORM_BYTES = 8 * MAX_FILE_BYTES;

const FILE_TOO_LARGE = refuse(
  "arquivo_grande",
  `O envio passa do limite de ${MAX_FILE_BYTES / MB} MB por arquivo.`,
  "reduza ou divida o arquivo e envie de novo na tela, ou com: flux doc anexar EP-n",
);
const FORM_TOO_LARGE = refuse(
  "arquivo_grande",
  `Os arquivos juntos passam do limite de ${MAX_FORM_BYTES / MB} MB por envio.`,
  "crie o épico com menos arquivos e envie os outros depois na tela, em Documentos.",
);

export async function readForm(request: Request): Promise<Result<FormData>> {
  const sent = await readBounded(request, MAX_FORM_BYTES, FORM_TOO_LARGE);
  if (!sent.ok) return sent;
  try {
    const headers = { "Content-Type": request.headers.get("content-type") ?? "" };
    return ok(await new Response(new Uint8Array(sent.value), { headers }).formData());
  } catch {
    return refuse(
      "dados_invalidos",
      "O envio não é um formulário válido.",
      "crie o épico na tela, em Novo épico, ou com: flux epico criar --titulo texto",
    );
  }
}

export async function readBounded(
  request: Request,
  limit: number,
  tooLarge: Refusal = FILE_TOO_LARGE,
): Promise<Result<Buffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return tooLarge;
  if (!request.body) return ok(Buffer.alloc(0));
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > limit) {
      reader.releaseLock();
      return tooLarge;
    }
    chunks.push(part.value);
  }
  return ok(Buffer.concat(chunks, size));
}
