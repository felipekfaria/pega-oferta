import { canalValido, type Canal } from "@/lib/canais";
import { fotosDosGrupos } from "@/lib/conversas";
import { responderSeMudou } from "@/lib/versao";
import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { anotarEscolha } from "@/lib/curadoria";
import { NICHOS } from "@/lib/nichos";
import {
  adicionarGrupo,
  atividadeDoGrupo,
  atualizarGrupo,
  enviarDoGrupo,
  esteiraDoGrupo,
  historicoAtividadeDoGrupo,
  listarGrupos,
  moverNaEsteira,
  removerGrupo,
  resumoDosGrupos,
  type ModoGrupo,
} from "@/lib/grupos";
import { mandarNoWhatsapp, emModoTeste, MSG_MODO_TESTE } from "@/lib/disparador";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const jid = params.get("esteira");
  if (jid) return responderSeMudou(req, () => esteiraDoGrupo(jid));
  const jidAtividade = params.get("atividade");
  if (jidAtividade) return NextResponse.json(atividadeDoGrupo(jidAtividade));
  const jidHistorico = params.get("historico_atividade");
  if (jidHistorico) return NextResponse.json({ dias: historicoAtividadeDoGrupo(jidHistorico) });
  const canal = canalValido(params.get("canal"));
  return responderSeMudou(req, () => listarComResumo(canal));
}

function listarComResumo(canal?: Canal) {
  const resumo = new Map(resumoDosGrupos(canal).map((r) => [r.jid, r]));
  const fotos = fotosDosGrupos();
  return {
    grupos: listarGrupos(canal).map((g) => ({
      ...g,
      foto: fotos.get(g.jid) || "",
      postadas_hoje: resumo.get(g.jid)?.postadas_hoje ?? 0,
      na_fila: resumo.get(g.jid)?.na_fila ?? 0,
    })),
    nichos: NICHOS.map((n) => ({ id: n.id, nome: n.nome })),
  };
}

export async function POST(req: Request) {
  const body = await lerCorpo<{
    acao?: string;
    jid?: string;
    nome?: string;
    instancia?: string;
    oferta_id?: string;
    quantidade?: number;
    texto?: string;
  }>(req, "acao", "jid", "nome", "instancia", "oferta_id", "texto");
  const jid = String(body.jid || "").trim();
  if (!jid) return NextResponse.json({ ok: false, erro: "Grupo sem identificador." }, { status: 400 });

  if (body.acao === "mensagem_livre") {
    const texto = String(body.texto || "").trim();
    if (!texto) return NextResponse.json({ ok: false, erro: "Mensagem vazia." }, { status: 400 });
    const grupo = listarGrupos().find((g) => g.jid === jid);
    const r = emModoTeste()
      ? { ok: true, detalhe: MSG_MODO_TESTE }
      : await mandarNoWhatsapp(jid, texto, "", grupo?.instancia || "");
    return NextResponse.json(r);
  }

  if (body.acao === "enviar") {
    const r = await enviarDoGrupo(jid, {
      ofertaId: body.oferta_id || undefined,
      quantidade: body.quantidade !== undefined ? Number(body.quantidade) : undefined,
    });
    return NextResponse.json({ ok: r.enviadas > 0, ...r });
  }
  if ((body.acao === "descartar" || body.acao === "voltar") && body.oferta_id) {
    moverNaEsteira(jid, body.oferta_id, body.acao === "descartar" ? "descartada" : "fila");
    // Tirar de um lugar so nao diz que a oferta e ruim
    if (body.acao !== "descartar") anotarEscolha(body.oferta_id, true);
    return NextResponse.json({ ok: true });
  }

  const grupo = adicionarGrupo(jid, String(body.nome || ""), String(body.instancia || ""));
  return NextResponse.json({ ok: true, grupo });
}

export async function PATCH(req: Request) {
  const body = await lerCorpo<Record<string, unknown>>(req);
  const jid = String(body.jid || "").trim();
  const n = (k: string) => (body[k] !== undefined && body[k] !== "" ? Number(body[k]) : undefined);
  const grupo = atualizarGrupo(jid, {
    nome: typeof body.nome === "string" ? body.nome : undefined,
    instancia: typeof body.instancia === "string" ? body.instancia : undefined,
    nichos: Array.isArray(body.nichos) ? body.nichos.map(String) : undefined,
    modo: body.modo === "auto" || body.modo === "manual" ? (body.modo as ModoGrupo) : undefined,
    desconto_min: n("desconto_min"),
    por_ciclo: n("por_ciclo"),
    intervalo_envio_min: n("intervalo_envio_min"),
    lojas: Array.isArray(body.lojas) ? (body.lojas.map(String) as never) : undefined,
    preco_min: n("preco_min"),
    preco_max: n("preco_max"),
    ativo: typeof body.ativo === "boolean" ? body.ativo : undefined,
    arte_whatsapp: body.arte_whatsapp === "gerada" || body.arte_whatsapp === "original" ? body.arte_whatsapp : undefined,
    arte_rede: body.arte_rede === "gerada" || body.arte_rede === "original" ? body.arte_rede : undefined,
    agente_ativo: typeof body.agente_ativo === "boolean" ? body.agente_ativo : undefined,
    agente_intervalo_horas: n("agente_intervalo_horas"),
    agente_janela_ini: n("agente_janela_ini"),
    agente_janela_fim: n("agente_janela_fim"),
  });
  if (!grupo) return NextResponse.json({ ok: false, erro: "Grupo nao encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true, grupo });
}

export async function DELETE(req: Request) {
  const jid = new URL(req.url).searchParams.get("jid");
  if (jid) removerGrupo(jid);
  return NextResponse.json({ ok: true });
}
