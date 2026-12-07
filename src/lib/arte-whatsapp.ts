/**
 * Decide o que mandar como imagem da oferta no WhatsApp e no Facebook: a foto original do produto
 * ou a arte gerada (quadrada, 1080x1080, mesma identidade do Outras Redes nos dois casos — um so
 * modelo, sem duplicar configuracao). Erro na geracao da arte nunca trava o disparo/publicacao:
 * cai pra foto original. A arte e identica pra qualquer destino que peca (mesma oferta, mesmo
 * modelo global), entao e gerada uma vez so e reusada por um tempo entre WhatsApp e Facebook.
 */
import { gerarArteStory, lerModeloArte } from "./arte-story";
import type { Oferta } from "./db";

type DadosArte = Pick<Oferta, "titulo" | "loja" | "preco" | "preco_antigo" | "desconto_pct" | "cupom" | "imagem_url">;

const TTL_MS = 10 * 60_000;
const MAX_ITENS = 50;
const cache = new Map<string, { jpeg: Buffer; em: number }>();

function limparCache() {
  const agora = Date.now();
  for (const [chave, v] of cache) {
    if (agora - v.em > TTL_MS) cache.delete(chave);
  }
  while (cache.size > MAX_ITENS) {
    const primeira = cache.keys().next().value;
    if (primeira === undefined) break;
    cache.delete(primeira);
  }
}

async function arteQuadradaCacheada(oferta: DadosArte & { id: string }): Promise<Buffer> {
  const vista = cache.get(oferta.id);
  if (vista && Date.now() - vista.em < TTL_MS) return vista.jpeg;
  const jpeg = await gerarArteStory(oferta, lerModeloArte(), "quadrado");
  cache.set(oferta.id, { jpeg, em: Date.now() });
  limparCache();
  return jpeg;
}

/**
 * Imagem pronta pra mandar ao WhatsApp: base64 da arte (gerada uma vez por oferta, reusada
 * pelos proximos grupos) ou a URL original, quando o grupo nao pediu arte ou a geracao falhou.
 */
export async function imagemParaWhatsapp(oferta: DadosArte & { id: string }, usarArte: boolean): Promise<{ base64?: string; url?: string }> {
  if (!usarArte) return { url: oferta.imagem_url || "" };
  try {
    const jpeg = await arteQuadradaCacheada(oferta);
    return { base64: jpeg.toString("base64") };
  } catch (e) {
    console.log(`[arte-whatsapp] falha ao gerar a arte da oferta ${oferta.id}, usando a foto original: ${e instanceof Error ? e.message : e}`);
    return { url: oferta.imagem_url || "" };
  }
}

/**
 * Imagem pronta pra publicar no Facebook (Buffer): o JPEG da arte (pra subir como asset) ou a
 * URL original, quando o canal nao pediu arte ou a geracao falhou.
 */
export async function imagemParaBuffer(oferta: DadosArte & { id: string }, usarArte: boolean): Promise<{ jpeg?: Buffer; url?: string }> {
  if (!usarArte) return { url: oferta.imagem_url || "" };
  try {
    const jpeg = await arteQuadradaCacheada(oferta);
    return { jpeg };
  } catch (e) {
    console.log(`[arte-whatsapp] falha ao gerar a arte (Facebook) da oferta ${oferta.id}, usando a foto original: ${e instanceof Error ? e.message : e}`);
    return { url: oferta.imagem_url || "" };
  }
}
