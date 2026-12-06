import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { PREFIXO_BUFFER, REDES_BUFFER } from "@/lib/buffer";
import { listarGrupos } from "@/lib/grupos";

export const dynamic = "force-dynamic";

/**
 * Canais de Outras Redes (Buffer) ja ligados na Esteira, pro agente externo saber
 * qual canal_id usar em /api/v1/disparar (destinos: ["buffer:<canal_id>"]).
 */
export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const canais = listarGrupos()
    .filter((g) => g.jid.startsWith(PREFIXO_BUFFER))
    .map((g) => ({
      canal_id: g.jid.slice(PREFIXO_BUFFER.length),
      destino: g.jid,
      nome: g.nome,
      rede: g.instancia,
      rede_label: REDES_BUFFER[g.instancia] || g.instancia,
      automatico: g.modo === "auto",
      intervalo_min: g.intervalo_envio_min,
    }));
  return NextResponse.json({ canais });
}
