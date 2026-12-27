import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { registrarEventoGrupo } from "@/lib/grupos";

export const dynamic = "force-dynamic";

interface CorpoGrupoEvento {
  jid?: string;
  tipo?: string;
  quantidade?: number;
  membros_atual?: number;
}

/** So pro servico do WhatsApp: entrou/saiu de um grupo (group-participants.update do Baileys). */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Só o serviço do WhatsApp." }, { status: 403 });
  }
  const body = await lerCorpo<CorpoGrupoEvento>(req);
  const jid = (body.jid || "").trim();
  if (!jid || (body.tipo !== "entrou" && body.tipo !== "saiu")) {
    return NextResponse.json({ ok: false });
  }
  registrarEventoGrupo(jid, body.tipo, Math.max(1, Number(body.quantidade) || 1), body.membros_atual);
  return NextResponse.json({ ok: true });
}
