import { chaveOpenAiConfigurada } from "./legenda-ia";
import { getDb } from "./db";
import { enviarMensagemLivre } from "./disparador";
import { relogioNoFuso } from "./disparador";
import { listarGrupos, atualizarAgenteUltimoEnvio } from "./grupos";

/**
 * Agente de IA que interage sozinho nos grupos: fora da esteira de ofertas, manda de
 * tempos em tempos uma mensagem de engajamento (pergunta, comentario, CTA leve) pra
 * manter o grupo vivo. So age dentro da janela de horario e do intervalo configurados
 * por grupo (ver Configurar na Central de Grupos). Sem chave de OpenAI, nao faz nada.
 */
const MODELO = "gpt-4o-mini";

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

const TIPOS_DE_MENSAGEM = [
  "uma pergunta curta e simpatica pro grupo (ex.: pede a opiniao deles sobre algum achadinho, ou pergunta o que estao procurando hoje)",
  "um comentario animado sobre estar sempre garimpando as melhores promocoes pra eles",
  "um lembrete leve e simpatico de que tem gente que perde promocao boa por nao estar online na hora certa, sem soar como anuncio chato",
  "uma mensagem de bom dia/boa tarde/boa noite (conforme o horario) animada, como quem cuida do grupo",
] as const;

/** Pede pra IA uma mensagem curta de engajamento pro grupo (texto livre, sem oferta especifica). */
export async function gerarMensagemAgente(): Promise<string | null> {
  const chave = lerCfg("openai_api_key");
  if (!chave) return null;

  const { h } = relogioNoFuso();
  const periodo = h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
  const tipo = TIPOS_DE_MENSAGEM[Math.floor(Math.random() * TIPOS_DE_MENSAGEM.length)];

  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
      body: JSON.stringify({
        model: MODELO,
        temperature: 0.9,
        max_tokens: 60,
        messages: [
          {
            role: "system",
            content:
              "Voce e quem administra um grupo de WhatsApp de promocoes, com jeito de amiga animada, perto do " +
              "povo, nunca formal ou de anuncio corporativo. Escreve UMA UNICA mensagem curta (1 frase, no maximo " +
              "2), pode usar 1-2 emojis, sem exagerar em caixa alta. Nao menciona nenhum produto especifico " +
              "(isso ja acontece em outras mensagens do grupo): essa mensagem e so pra manter o grupo vivo e " +
              `engajado. Periodo do dia: ${periodo}. Responda so com a mensagem, sem aspas.`,
          },
          { role: "user", content: `Escreva ${tipo}.` },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const texto = data.choices?.[0]?.message?.content?.trim();
    return texto ? texto.slice(0, 300) : null;
  } catch {
    return null;
  }
}

/** Esse grupo pode receber uma mensagem do agente agora (dentro da janela e ja passou o intervalo)? */
function podeAgora(g: ReturnType<typeof listarGrupos>[number]): boolean {
  if (!g.agente_ativo || !g.ativo) return false;
  const { h } = relogioNoFuso();
  const dentroDaJanela =
    g.agente_janela_ini <= g.agente_janela_fim
      ? h >= g.agente_janela_ini && h < g.agente_janela_fim
      : h >= g.agente_janela_ini || h < g.agente_janela_fim; // janela vira a meia-noite
  if (!dentroDaJanela) return false;
  if (!g.agente_ultimo_envio) return true;
  const passou = Date.now() - new Date(g.agente_ultimo_envio).getTime();
  return passou >= g.agente_intervalo_horas * 60 * 60 * 1000;
}

/** Roda uma rodada do agente: para cada grupo elegivel agora, gera e manda uma mensagem. */
export async function rodadaDoAgente(): Promise<{ enviadas: number }> {
  if (!chaveOpenAiConfigurada()) return { enviadas: 0 };
  const elegiveis = listarGrupos().filter((g) => !g.jid.startsWith("buffer:") && podeAgora(g));
  let enviadas = 0;
  for (const g of elegiveis) {
    const texto = await gerarMensagemAgente();
    if (!texto) continue;
    const r = await enviarMensagemLivre(g.jid, texto, g.instancia || undefined);
    atualizarAgenteUltimoEnvio(g.jid);
    if (r.ok) enviadas++;
  }
  return { enviadas };
}
