import { getDb } from "./db";
import { NICHOS_POR_ID } from "./nichos";

/**
 * Legenda gerada por IA (OpenAI): cada oferta ganha um texto no tom certo pro nicho
 * (fala de mae pra produto de bebe, fala de treino pra fitness, etc), em vez do
 * template fixo. Sem chave configurada, ou se a chamada falhar, quem chamou cai
 * de volta no template normal (ver formatarMensagemOferta).
 */
const MODELO = "gpt-4o-mini";

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

export function chaveOpenAiConfigurada(): boolean {
  return Boolean(lerCfg("openai_api_key"));
}

export function salvarChaveOpenAi(chave: string) {
  gravarCfg("openai_api_key", chave.trim());
}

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

/** Pede pra IA uma headline curta e impactante no tom do nicho da oferta. null = usar o template normal. */
export async function gerarLegendaIa(o: DadosLegenda): Promise<string | null> {
  const chave = lerCfg("openai_api_key");
  if (!chave) return null;

  const nichoId = (o.nichos || "").split(",").filter(Boolean)[0];
  const nomeNicho = nichoId ? NICHOS_POR_ID.get(nichoId)?.nome : undefined;
  const loja = NOMES_LOJAS[o.loja] || o.loja;

  const prompt = [
    `Produto: ${o.titulo}`,
    `Loja: ${loja}`,
    o.preco > 0 ? `Preço: R$ ${o.preco.toFixed(2)}` : "",
    o.desconto_pct ? `Desconto: ${o.desconto_pct}%` : "",
    o.cupom ? `Cupom: ${o.cupom}` : "",
    nomeNicho ? `Categoria: ${nomeNicho}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
      body: JSON.stringify({
        model: MODELO,
        temperature: 0.8,
        max_tokens: 60,
        messages: [
          {
            role: "system",
            content:
              "Você escreve UMA ÚNICA frase curta e impactante (headline), tipo chamada de anúncio, pra grupos de " +
              "WhatsApp de ofertas. Máximo 80 caracteres, nunca mais de uma frase. Fale no tom certo pra categoria do " +
              "produto: se for item de bebê/criança, fale como quem indica pra uma mãe; se for fitness/suplemento, fale " +
              "de treino e resultado; se for casa/cozinha ou decoração, fale de transformar o ambiente/rotina; e assim " +
              "por diante pra cada categoria. Direto, brasileiro, no máximo 1 emoji (pode não ter nenhum), sem inventar " +
              "características do produto que não foram informadas, sem repetir preço/desconto/cupom (isso já aparece " +
              "em outra parte da mensagem). Exemplos do estilo esperado: \"Transforme seu cantinho da beleza!\", " +
              "\"Treino pesado pede recuperação de verdade.\", \"Sua cozinha merece essa praticidade.\". Responda só " +
              "com a frase, sem aspas, sem ponto final desnecessário.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const texto = data.choices?.[0]?.message?.content?.trim();
    return texto ? texto.slice(0, 120) : null;
  } catch {
    return null;
  }
}

/**
 * Legenda de uma oferta especifica, gerada uma unica vez e guardada em ofertas.legenda_ia
 * (nao gera de novo a cada reenvio/preview). String vazia = sem IA configurada ou a chamada falhou.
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
  if (!chaveOpenAiConfigurada()) return "";
  const legenda = await gerarLegendaIa({ ...oferta, nichos: oferta.nichos ?? null });
  if (legenda) {
    getDb().prepare("UPDATE ofertas SET legenda_ia = ? WHERE id = ?").run(legenda, oferta.id);
  }
  return legenda || "";
}
