import { NextResponse } from "next/server";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { registrarEventoGrupo } from "@/lib/grupos";

export const dynamic = "force-dynamic";

/** So pro servico do WhatsApp: entrou/saiu de um grupo (group-participants.update do Baileys). */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Nao autorizado." }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    jid?: string;
    tipo?: string;
    quantidade?: number;
    membros_atual?: number;
  };
  const jid = (body.jid || "").trim();
  if (!jid || (body.tipo !== "entrou" && body.tipo !== "saiu")) {
    return NextResponse.json({ ok: false });
  }
  registrarEventoGrupo(jid, body.tipo, Math.max(1, Number(body.quantidade) || 1), body.membros_atual);
  return NextResponse.json({ ok: true });
}
