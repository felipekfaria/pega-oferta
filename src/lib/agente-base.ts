import type { Nivel } from "./api-tokens";
import { CANAIS, canalDoDestino, type Canal } from "./canais";
import type { Oferta } from "./db";
import { getDbDiario } from "./diario";
import { destinosDaOferta } from "./funil";
import { lerLista } from "./quebra";
import type { Motivo } from "./veredito";

// O que as ferramentas do agente dividem entre si.

export interface Ferramenta {
  nome: string;
  nivel: Nivel;
  descricao: string;
  campos?: Record<string, { type: "string" | "integer"; description: string; enum?: string[] }>;
  obrigatorios?: string[];
  fazer: (a: Record<string, unknown>, quem: string) => unknown;
}
/** Pedido que nao da para atender. O agente recebe o motivo e pode tentar outra coisa. */
export class ErroAgente extends Error {}
/** Resposta com imagem: vai como imagem de verdade, e nao como um texto enorme em base64. */
export class ImagemAgente {
  constructor(
    readonly dados: Record<string, unknown>,
    readonly jpeg: Buffer
  ) {}
}

export const texto = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const numero = (v: unknown, padrao: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || padrao));
const IDS_CANAIS = CANAIS.map((c) => c.id);
export const CANAL = { type: "string" as const, description: "Só este canal. Vazio: todos.", enum: IDS_CANAIS as string[] };
export const ID = { type: "string" as const, description: "O id da oferta, que vem em procurar_ofertas." };
export const PORQUE = { type: "string" as const, description: "Por que você está fazendo isso, em uma frase. Aparece no diário da pessoa." };

export function pegar(id: unknown): Oferta {
  const o = getDbDiario().prepare("SELECT * FROM ofertas WHERE id = ? AND exemplo = 0 AND status != 'descartada'").get(texto(id)) as unknown as Oferta | undefined;
  if (!o) throw new ErroAgente("Não achei essa oferta, ou ela já venceu.");
  return o;
}
/** O que falta para a oferta poder andar. "" = pode. So a pessoa libera o que a Sala de quebra segurou. */
export function presa(o: Oferta): string {
  const q = getDbDiario().prepare("SELECT passa, motivos FROM quebra WHERE oferta_id = ?").get(o.id) as { passa: number | null; motivos: string } | undefined;
  if (!q || q.passa === 1) return "";
  if (q.passa === null) return "O preço ainda está sendo conferido. Tente de novo em um minuto.";
  return `A Sala de quebra segurou: ${lerLista<Motivo>(q.motivos)[0]?.texto || "preço sem confirmar"}. Só a pessoa libera, no painel.`;
}
export const alvosDa = (o: Oferta, canal?: Canal) => destinosDaOferta(o.id).filter((d) => (!canal || canalDoDestino(d.jid) === canal) && d.status !== "enviada");
