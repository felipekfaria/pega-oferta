import { converterLinkAfiliado, desencurtarUrl, detectarLoja, ehPaginaDeProduto } from "./afiliado";
import { conversaDo, type EventoZap } from "./conversas";
import { getDb, type Marca } from "./db";
import { emModoTeste } from "./disparador";
import { oQueEstaSeguro } from "./pausas";
import { responderNaConversa } from "./responder-sozinho";
import { finalizarLinkAfiliado } from "./shopee-api";

// Customizacao desta operacao (nao existe no projeto original): cliente manda o link de um produto no
// privado e recebe de volta so o mesmo link, com a nossa tag. Vale mesmo com Conversas e "responder
// sozinho" desligados. Calado quando a loja nao e conhecida, nao e pagina de produto ou algo falha.

const HORA = 3600_000;
const VALE_POR = 10 * 60_000;
/** Protegem o numero, e param dois robos que ficariam respondendo um ao outro. */
const POR_PESSOA_HORA = 10;
const POR_HORA = 60;

const vistos = new Set<string>();
let respostas: Array<{ quem: string; em: number }> = [];

/** O primeiro link da mensagem, sem a pontuacao que vem grudada no fim. */
export const linkDaMensagem = (texto: string) => texto.match(/https?:\/\/[^\s<>"]+/i)?.[0].replace(/[.,;:!?)\]}*_~]+$/, "") || "";

/** O link do produto com a nossa tag. "" = nao da para converter. */
export async function converterLinkDeProduto(bruto: string): Promise<string> {
  const url = await desencurtarUrl(bruto);
  if (detectarLoja(url) === "outra" || !ehPaginaDeProduto(url)) return "";
  const marca = getDb().prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as Marca | undefined;
  if (!marca) return "";
  const r = await finalizarLinkAfiliado(converterLinkAfiliado(url, marca), url);
  return r.convertido ? r.urlAfiliado : "";
}

const parado = (e: EventoZap) => emModoTeste() || oQueEstaSeguro().tudo || Boolean(conversaDo(e)?.bloqueada);

/** true = respondeu com o link convertido (ou ja tinha atendido essa mensagem). */
export async function responderLinkDeProduto(e: EventoZap): Promise<boolean> {
  if (e.minha || e.eu || !e.id || !e.jid) return false;
  const link = linkDaMensagem(e.texto || "");
  if (!link || !(Date.now() - Date.parse(e.em || "") < VALE_POR)) return false;
  // O servico do WhatsApp insiste quando o painel demora: a mesma mensagem pode chegar mais de uma vez
  const chave = `${e.instancia}|${e.id}`;
  if (vistos.has(chave)) return true;
  if (parado(e)) return false;
  vistos.add(chave);
  if (vistos.size > 500) vistos.delete(vistos.values().next().value!);

  const quem = `${e.instancia}|${e.jid}`;
  respostas = respostas.filter((r) => Date.now() - r.em < HORA);
  if (respostas.length >= POR_HORA || respostas.filter((r) => r.quem === quem).length >= POR_PESSOA_HORA) return false;
  const vez = { quem, em: Date.now() };
  respostas.push(vez);

  let convertido = "";
  try {
    convertido = await converterLinkDeProduto(link);
  } catch (erro) {
    console.error("[link no privado]", erro instanceof Error ? erro.message : erro);
  }
  if (!convertido || parado(e)) {
    respostas = respostas.filter((r) => r !== vez);
    return false;
  }
  await responderNaConversa(e, { texto: convertido, foto: "" });
  return true;
}
