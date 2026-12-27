import { iaLigada, perguntar } from "./ia/config";
import { emModoTeste, MSG_MODO_TESTE, mandarNoWhatsapp, relogioNoFuso } from "./disparador";
import { atualizarAgenteUltimoEnvio, listarGrupos, type GrupoAuto } from "./grupos";
import { canalDoDestino } from "./canais";

/**
 * Agente de engajamento: fora da esteira de ofertas, manda de tempos em tempos uma mensagem
 * simpatica pro grupo (pergunta, comentario, bom dia/tarde/noite) pra manter o grupo vivo. So
 * age dentro da janela de horario e do intervalo configurados por grupo (ver Configurar na
 * Central de Grupos). Sem IA ligada, nao faz nada. Nao tem nenhuma relacao com o agente de IA
 * externo (src/lib/agente.ts), que serve pra Claude/GPT/etc operarem o painel via MCP.
 */

const TIPOS_DE_MENSAGEM = [
  "uma pergunta curta e simpatica pro grupo (ex.: pede a opiniao deles sobre algum achadinho, ou pergunta o que estao procurando hoje)",
  "um comentario animado sobre estar sempre garimpando as melhores promocoes pra eles",
  "um lembrete leve e simpatico de que tem gente que perde promocao boa por nao estar online na hora certa, sem soar como anuncio chato",
  "uma mensagem de bom dia/boa tarde/boa noite (conforme o horario) animada, como quem cuida do grupo",
] as const;

const SISTEMA_BASE =
  "Voce e quem administra um grupo de WhatsApp de promocoes, com jeito de amiga animada, perto do " +
  "povo, nunca formal ou de anuncio corporativo. Escreve UMA UNICA mensagem curta (1 frase, no maximo " +
  "2), pode usar 1-2 emojis, sem exagerar em caixa alta. Nao menciona nenhum produto especifico " +
  "(isso ja acontece em outras mensagens do grupo): essa mensagem e so pra manter o grupo vivo e " +
  "engajado. Responda so com a mensagem, sem aspas.";

/** Pede pra IA uma mensagem curta de engajamento pro grupo (texto livre, sem oferta especifica). */
export async function gerarMensagemEngajamento(): Promise<string | null> {
  if (!iaLigada()) return null;

  const { h } = relogioNoFuso();
  const periodo = h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
  const tipo = TIPOS_DE_MENSAGEM[Math.floor(Math.random() * TIPOS_DE_MENSAGEM.length)];

  try {
    const texto = await perguntar(
      `${SISTEMA_BASE} Periodo do dia: ${periodo}.`,
      [{ papel: "usuario", texto: `Escreva ${tipo}.` }],
      60
    );
    return texto ? texto.trim().slice(0, 300) : null;
  } catch {
    return null;
  }
}

/** Esse grupo pode receber uma mensagem de engajamento agora (dentro da janela e ja passou o intervalo)? */
function podeAgora(g: GrupoAuto): boolean {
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

/** Roda uma rodada do agente de engajamento: pra cada grupo elegivel agora, gera e manda uma mensagem. */
export async function rodadaDoEngajamento(): Promise<{ enviadas: number }> {
  if (!iaLigada()) return { enviadas: 0 };
  const elegiveis = listarGrupos().filter((g) => canalDoDestino(g.jid) === "whatsapp" && podeAgora(g));
  let enviadas = 0;
  for (const g of elegiveis) {
    const texto = await gerarMensagemEngajamento();
    if (!texto) continue;
    const r = emModoTeste()
      ? { ok: true, detalhe: MSG_MODO_TESTE }
      : await mandarNoWhatsapp(g.jid, texto, "", g.instancia || "");
    atualizarAgenteUltimoEnvio(g.jid);
    if (r.ok) enviadas++;
  }
  return { enviadas };
}
