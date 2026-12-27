import { getDb } from "../db";
import { iaLigada, perguntar } from "./config";
import { chamar } from "./modelo";

const chaveOpenAi = () =>
  ((getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'openai_api_key'").get() as { valor: string } | undefined)?.valor || "").trim();

export const temIaDeTexto = () => iaLigada() || Boolean(chaveOpenAi());

/**
 * Uma frase para o grupo. Usa a IA ligada na tela IA; sem ela, a chave da OpenAI salva antes da 2.0,
 * que serve so para estes textos e nao liga as outras funcoes de IA.
 */
export async function escreverCurto(sistema: string, pedido: string, temperatura: number): Promise<string> {
  const mensagens = [{ papel: "usuario" as const, texto: pedido }];
  // Sem limite apertado aqui: em modelo que pensa, o pensamento gasta os tokens e a resposta volta vazia
  if (iaLigada()) return perguntar(sistema, mensagens);
  const r = await chamar({ provedor: "openai", chave: chaveOpenAi(), modelo: "gpt-4o-mini", url: "", sistema, mensagens, maxTokens: 60, temperatura, timeoutMs: 12_000 });
  return r.texto;
}
