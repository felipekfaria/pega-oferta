import { getDb } from "./db";
import { formatarPreco } from "./moeda";
import { NICHOS_POR_ID } from "./nichos";
import { ErroIa } from "./ia/modelo";
import { escreverCurto, temIaDeTexto } from "./ia/texto-curto";

/**
 * Legenda gerada por IA: cada oferta ganha um texto no estilo de quem indica um achadinho pra
 * uma amiga, animada de verdade, em vez do template fixo. Sem IA (ver ia/texto-curto), ou se a chamada falhar, quem chamou cai de volta no
 * template normal (ver formatarMensagemOferta).
 */

export interface DadosLegenda {
  titulo: string;
  loja: string;
  preco: number;
  desconto_pct: number | null;
  cupom: string;
  nichos: string | null;
}

const NOMES_LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
};

const SISTEMA =
  "Você escreve a legenda de abertura de ofertas pra grupos de WhatsApp, no estilo de quem indica uma " +
  "achadinho pra uma amiga, animada de verdade — não é copy de anúncio formal. UMA ÚNICA frase bem curta " +
  "(até 6-8 palavras), com parte em CAIXA ALTA pra dar ênfase, terminando com `‼️‼️` ou 1-2 emojis que " +
  "combinem com o produto. Fale no tom certo pra categoria: item de bebê/criança fala como quem indica pra " +
  "uma mãe, fitness fala de treino e resultado, casa/decoração fala de organização e capricho, e assim por " +
  "diante. IMPORTANTE: releia o campo \"Produto\" antes de responder e fale só sobre ESSE produto exato — " +
  "nunca mencione ou dê a entender outro tipo de item, mesmo que pareça da mesma categoria (ex: se o " +
  "produto é um tênis, não fale de sandália; se é uma penteadeira, não fale de cômoda). Sem inventar " +
  "característica do produto que não foi informada, sem repetir preço/desconto/cupom (isso já aparece em " +
  "outra parte da mensagem). Exemplos exatos do estilo esperado: \"PRA LEVAR HOJE ‼️‼️\", \"PENTEADEIRA " +
  "LINDA PARA AS MENINAS🌸\", \"FICA TUDO ORGANIZADINHO 😉😉\", \"A MELHOR BOIA QUE JÁ USAMOS‼️🥰\", " +
  "\"AMEEEEI💕👑\". Responda só com a frase, sem aspas.";

/** Pede pra IA uma legenda curta no estilo "amiga animada" pro tom do nicho da oferta. null = usar o template normal. */
export async function gerarLegendaIa(o: DadosLegenda): Promise<string | null> {
  if (!temIaDeTexto()) return null;

  const nichoId = (o.nichos || "").split(",").filter(Boolean)[0];
  const nomeNicho = nichoId ? NICHOS_POR_ID.get(nichoId)?.nome : undefined;
  const loja = NOMES_LOJAS[o.loja] || o.loja;

  const prompt = [
    `Produto: ${o.titulo}`,
    `Loja: ${loja}`,
    o.preco > 0 ? `Preço: ${formatarPreco(o.preco)}` : "",
    o.desconto_pct ? `Desconto: ${o.desconto_pct}%` : "",
    o.cupom ? `Cupom: ${o.cupom}` : "",
    nomeNicho ? `Categoria: ${nomeNicho}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const texto = await escreverCurto(SISTEMA, prompt, 0.6);
    return texto ? texto.trim().slice(0, 60) : null;
  } catch (e) {
    if (e instanceof ErroIa) {
      console.error("[legenda]", e.message);
      return null;
    }
    throw e;
  }
}

/**
 * Legenda de uma oferta especifica, gerada uma unica vez e guardada em ofertas.legenda_ia
 * (nao gera de novo a cada reenvio/preview). String vazia = sem IA ligada ou a chamada falhou.
 */
export async function obterLegendaIa(oferta: {
  id: string;
  legenda_ia?: string;
  titulo: string;
  loja: string;
  preco: number;
  desconto_pct: number | null;
  cupom: string;
  nichos?: string | null;
}): Promise<string> {
  if (oferta.legenda_ia) return oferta.legenda_ia;
  if (!temIaDeTexto()) return "";
  const legenda = await gerarLegendaIa({ ...oferta, nichos: oferta.nichos ?? null });
  if (legenda) {
    getDb().prepare("UPDATE ofertas SET legenda_ia = ? WHERE id = ?").run(legenda, oferta.id);
  }
  return legenda || "";
}
