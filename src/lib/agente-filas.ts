import { CANAL, ErroAgente, ID, numero, pegar, PORQUE, presa, alvosDa, texto, type Ferramenta } from "./agente-base";
import { canalDoDestino, canalValido } from "./canais";
import { abrirNotas } from "./curadoria";
import { getConfigOperacao, type Oferta } from "./db";
import { anotar, getDbDiario, retratoDaEsteira } from "./diario";
import { atividadeDoGrupo, atualizarGrupo, filaNaOrdem, grupoPorJid, listarGrupos, MAX_NA_FRENTE, motivoDescarte, moverNaEsteira, porNaFrente, resumoDosGrupos, type GrupoAuto } from "./grupos";
import { contadorDeCliques } from "./link-proprio";
import { lerRegrasRedes } from "./regras-redes";
import { DIAS_PEDIDA, esquecerPalavra, MAX_PEDIDAS, palavrasPedidas, pedirPalavra } from "./shopee-pedidas";

// Cuidar de cada fila: ver o que o grupo recebe e como reage, escolher a ordem e acertar os filtros, sempre dentro de limites.

export const DESTINO = { type: "string" as const, description: "O id de um grupo ou perfil, que vem em ver_destinos." };

function acharDestino(v: unknown): GrupoAuto {
  const g = grupoPorJid(texto(v));
  if (!g) throw new ErroAgente("Não achei esse destino. Use o id que vem em ver_destinos.");
  return g;
}

/** Por que a oferta nao entra nesse destino. "" = entra. O nicho pode ser ignorado quando o agente escolheu o destino. */
function naoServe(g: GrupoAuto, o: Oferta, ignorarNicho: boolean): string {
  const regras = canalDoDestino(g.jid) === "redes" ? lerRegrasRedes() : undefined;
  return motivoDescarte(ignorarNicho ? { ...g, nichos: [] } : g, o as unknown as Parameters<typeof motivoDescarte>[1], regras) || "";
}

export function agirNaFila(a: Record<string, unknown>, quem: string, para: "fila" | "descartada") {
  const o = pegar(a.id);
  const motivo = para === "fila" ? presa(o) : "";
  if (motivo) throw new ErroAgente(motivo);
  if (a.canal && !canalValido(a.canal)) throw new ErroAgente("Esse canal não existe.");
  const so = a.destino ? acharDestino(a.destino) : null;
  const possiveis = alvosDa(o, so ? undefined : canalValido(a.canal)).filter((d) => (!so || d.jid === so.jid) && (para === "fila" ? d.status !== "fila" : d.status === "fila"));
  if (!possiveis.length) return { ok: true, detalhe: para === "fila" ? "Já estava na fila ou já saiu." : "Não estava em nenhuma fila." };
  const fora: Array<{ nome: string; motivo: string }> = [];
  const alvos = possiveis.filter((d) => {
    const g = para === "fila" ? grupoPorJid(d.jid) : null;
    const nao = g ? naoServe(g, o, Boolean(so)) : "";
    if (nao) fora.push({ nome: d.nome, motivo: nao });
    return !nao;
  });
  if (!alvos.length) throw new ErroAgente(`Não combina com ${so ? "esse destino" : "nenhum destino"}: ${fora.map((f) => `${f.nome}: ${f.motivo}`).join("; ")}`);
  const antes = retratoDaEsteira([o.id], alvos.map((d) => d.jid));
  for (const d of alvos) moverNaEsteira(d.jid, o.id, para, quem);
  const onde = alvos.map((d) => d.nome).join(", ");
  anotar({ quem, fez: para === "fila" ? `Pôs ${o.titulo} na fila de ${onde}` : `Tirou ${o.titulo} da fila de ${onde}`, porque: texto(a.porque, 300), ofertaId: o.id, volta: { esteira: antes } });
  return { ok: true, destinos: alvos.map((d) => d.nome), ...(fora.length ? { ficou_de_fora: fora } : {}) };
}

/** Contagem por um campo, do maior para o menor. */
function contar(itens: string[]) {
  const n = new Map<string, number>();
  for (const i of itens) n.set(i, (n.get(i) || 0) + 1);
  return Object.fromEntries([...n].sort((x, y) => y[1] - x[1]).slice(0, 8));
}

function comoVai(g: GrupoAuto, desde: string) {
  const db = getDbDiario();
  const cliquesDe = contadorDeCliques(desde, g.jid);
  const saiu = (
    db.prepare("SELECT DISTINCT o.id, o.titulo, o.loja, o.nichos FROM envios e JOIN ofertas o ON o.id = e.oferta_id WHERE e.destino = ? AND e.status = 'enviado' AND e.criado_em >= ?").all(g.jid, desde) as Array<{ id: string; titulo: string; loja: string; nichos: string | null }>
  ).map((o) => ({ ...o, cliques: cliquesDe(o.id) }));
  const eventos = db.prepare("SELECT tipo, COALESCE(SUM(quantidade), 0) AS n FROM grupo_eventos WHERE jid = ? AND criado_em >= ? GROUP BY tipo").all(g.jid, desde) as Array<{ tipo: string; n: number }>;
  const motivos = db.prepare("SELECT motivo, COUNT(*) AS n FROM grupo_esteira WHERE jid = ? AND status = 'descartada' AND atualizado_em >= ? GROUP BY motivo ORDER BY n DESC LIMIT 6").all(g.jid, desde);
  return {
    entraram: eventos.find((e) => e.tipo === "entrou")?.n || 0,
    sairam: eventos.find((e) => e.tipo === "saiu")?.n || 0,
    ofertas_enviadas: saiu.length,
    por_loja: contar(saiu.map((o) => o.loja)),
    por_nicho: contar(saiu.flatMap((o) => (o.nichos || "sem nicho").split(",").filter(Boolean))),
    mais_clicadas: saiu.filter((o) => o.cliques).sort((x, y) => y.cliques - x.cliques).slice(0, 5).map((o) => ({ titulo: o.titulo, cliques: o.cliques })),
    nao_entraram: motivos,
  };
}

/** O agente acerta aos poucos: fora disso, so a pessoa. O intervalo minimo protege o numero do WhatsApp. */
const LIMITES = {
  desconto_min: { min: 5, max: 60, nome: "desconto mínimo" },
  intervalo_min: { min: 15, max: 240, nome: "intervalo em minutos" },
  preco_min: { min: 0, max: 200, nome: "preço mínimo" },
  preco_max: { min: 0, max: 10_000, nome: "preço máximo" },
};
const DESCANSO_HORAS = 20;

export const FERRAMENTAS_DA_FILA: Ferramenta[] = [
  {
    nome: "ver_destinos",
    nivel: "ler",
    descricao:
      "Cada grupo e perfil: assunto (nichos), filtros, ritmo, tamanho da fila e como foi nos últimos dias (quem entrou e saiu, o que foi enviado por loja e por nicho, cliques e por que ofertas ficaram de fora). Comece por aqui.",
    campos: { dias: { type: "integer", description: "De quantos dias para cá, de 1 a 30. Padrão: 7." } },
    fazer: (a) => {
      const desde = new Date(Date.now() - numero(a.dias, 7, 1, 30) * 86_400_000).toISOString();
      const resumo = new Map(resumoDosGrupos().map((r) => [r.jid, r]));
      const redes = lerRegrasRedes();
      return {
        destinos: listarGrupos().filter((g) => g.ativo).map((g) => ({
          id: g.jid,
          nome: g.nome,
          canal: canalDoDestino(g.jid),
          sai_sozinho: g.modo === "auto",
          nichos: g.nichos.length ? g.nichos : "todos",
          lojas: g.lojas.length ? g.lojas : "todas",
          desconto_min: g.desconto_min,
          preco_min: g.preco_min,
          preco_max: g.preco_max || "sem teto",
          intervalo_min: g.intervalo_envio_min,
          ultimo_envio: g.ultimo_envio,
          membros: atividadeDoGrupo(g.jid).membros_atual || null,
          na_fila: resumo.get(g.jid)?.na_fila ?? 0,
          enviadas_hoje: resumo.get(g.jid)?.postadas_hoje ?? 0,
          periodo: comoVai(g, desde),
        })),
        regras_das_redes: { nota_min: redes.nota_min, limite_dia: redes.limite_dia, horario: `${redes.horario_inicio} às ${redes.horario_fim}`, nao_repetir_dias: redes.nao_repetir_dias },
        buscas_pedidas_na_shopee: palavrasPedidas(),
      };
    },
  },
  {
    nome: "ver_fila",
    nivel: "ler",
    descricao: "A fila de um destino na ordem em que vai sair, ou as ofertas que ficaram de fora dele com o motivo (para achar as que o painel classificou errado).",
    campos: { destino: DESTINO, lista: { type: "string", description: "fila (padrão) ou fora.", enum: ["fila", "fora"] }, quantas: { type: "integer", description: "De 1 a 60. Padrão: 30." } },
    obrigatorios: ["destino"],
    fazer: (a) => {
      const g = acharDestino(a.destino);
      const quantas = numero(a.quantas, 30, 1, 60);
      const horas = Number(getConfigOperacao().expirar_ofertas_horas) || 0;
      const db = getDbDiario();
      const fora = a.lista === "fora";
      const ids = fora
        ? (db.prepare("SELECT x.oferta_id AS id FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id WHERE x.jid = ? AND x.status = 'descartada' AND o.status != 'descartada' AND o.criado_em >= ? ORDER BY o.criado_em DESC LIMIT ?").all(g.jid, horas ? new Date(Date.now() - horas * 3600_000).toISOString() : "", quantas) as Array<{ id: string }>).map((l) => l.id)
        : filaNaOrdem(g.jid, quantas);
      const notaDe = abrirNotas();
      const ler = db.prepare("SELECT o.*, x.motivo, x.na_frente FROM ofertas o JOIN grupo_esteira x ON x.oferta_id = o.id WHERE o.id = ? AND x.jid = ?");
      return {
        destino: g.nome,
        ofertas: ids.map((id, i) => {
          const o = ler.get(id, g.jid) as unknown as Oferta & { motivo: string; na_frente: string; nichos: string | null };
          const { nota, ganho } = notaDe(o);
          return {
            ...(fora ? { motivo: o.motivo } : { posicao: i + 1, na_frente: Boolean(o.na_frente) }),
            id, titulo: o.titulo, loja: o.loja, preco: o.preco, desconto_pct: o.desconto_pct, cupom: o.cupom, nota, ganho: ganho || null, nichos: o.nichos || "", chegou: o.criado_em,
            vence: horas ? new Date(Date.parse(o.criado_em) + horas * 3600_000).toISOString() : null,
          };
        }),
      };
    },
  },
  {
    nome: "ver_pedidos",
    nivel: "ler",
    descricao: "O que as pessoas pediram (produto e até quanto pagam), sem dizer quem pediu.",
    fazer: () => getDbDiario().prepare("SELECT desejo_produto AS produto, MAX(desejo_preco_max) AS ate, COUNT(*) AS pessoas FROM crm_contatos WHERE status = 'ativo' AND desejo_produto != '' GROUP BY LOWER(desejo_produto) ORDER BY pessoas DESC LIMIT 40").all(),
  },
  {
    nome: "passar_na_frente",
    nivel: "fila",
    descricao: `Faz a oferta sair antes das outras na fila de um destino, no ritmo normal dele. Até ${MAX_NA_FRENTE} por destino; a primeira que passou sai primeiro. Com acao = voltar, ela volta ao lugar dela.`,
    campos: { id: ID, destino: DESTINO, acao: { type: "string", description: "passar (padrão) ou voltar.", enum: ["passar", "voltar"] }, porque: PORQUE },
    obrigatorios: ["id", "destino", "porque"],
    fazer: (a, quem) => {
      const o = pegar(a.id);
      const g = acharDestino(a.destino);
      const sim = a.acao !== "voltar";
      const motivo = sim ? presa(o) : "";
      if (motivo) throw new ErroAgente(motivo);
      const antes = Boolean((getDbDiario().prepare("SELECT na_frente FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(g.jid, o.id) as { na_frente: string } | undefined)?.na_frente);
      const r = porNaFrente(g.jid, o.id, sim);
      if (r === "fora da fila") throw new ErroAgente("Essa oferta não está na fila desse destino. Use por_na_fila antes.");
      if (r === "cheio") throw new ErroAgente(`Já tem ${MAX_NA_FRENTE} na frente. Espere saírem ou devolva uma com acao = voltar.`);
      if (antes === sim) return { ok: true, detalhe: "Já estava assim." };
      anotar({ quem, fez: sim ? `Passou ${o.titulo} na frente em ${g.nome}` : `Devolveu ${o.titulo} ao lugar dela em ${g.nome}`, porque: texto(a.porque, 300), ofertaId: o.id, volta: { frente: { jid: g.jid, oferta_id: o.id, antes } } });
      return { ok: true };
    },
  },
  {
    nome: "ajustar_destino",
    nivel: "fila",
    descricao:
      `Acerta os filtros e o ritmo de um destino. Mande só o que muda. Limites: desconto de ${LIMITES.desconto_min.min} a ${LIMITES.desconto_min.max}%, intervalo de ${LIMITES.intervalo_min.min} a ${LIMITES.intervalo_min.max} minutos, preço mínimo até ${LIMITES.preco_min.max}, preço máximo até ${LIMITES.preco_max.max} (0 = sem teto). ` +
      `Uma mudança por destino a cada ${DESCANSO_HORAS} horas, para dar tempo de ver o efeito. Lojas, nichos e ligar ou desligar, só a pessoa.`,
    campos: {
      destino: DESTINO,
      desconto_min: { type: "integer", description: "Desconto mínimo em %." },
      intervalo_min: { type: "integer", description: "De quantos em quantos minutos sai uma oferta." },
      preco_min: { type: "integer", description: "Preço mínimo." },
      preco_max: { type: "integer", description: "Preço máximo. 0 = sem teto." },
      porque: PORQUE,
    },
    obrigatorios: ["destino", "porque"],
    fazer: (a, quem) => {
      const g = acharDestino(a.destino);
      const agora = { desconto_min: g.desconto_min, intervalo_min: g.intervalo_envio_min, preco_min: g.preco_min, preco_max: g.preco_max };
      const novo = { ...agora };
      for (const k of Object.keys(LIMITES) as Array<keyof typeof LIMITES>) {
        if (a[k] === undefined || a[k] === null) continue;
        const v = Number(a[k]);
        const l = LIMITES[k];
        if (!Number.isInteger(v) || v < l.min || v > l.max) throw new ErroAgente(`O ${l.nome} vai de ${l.min} a ${l.max}.`);
        novo[k] = v;
      }
      if (novo.preco_max > 0 && novo.preco_max <= novo.preco_min) throw new ErroAgente("O preço máximo precisa ser maior que o mínimo.");
      const mudou = (Object.keys(LIMITES) as Array<keyof typeof LIMITES>).filter((k) => novo[k] !== agora[k]);
      if (!mudou.length) return { ok: true, detalhe: "Já estava assim." };
      const recente = getDbDiario()
        .prepare("SELECT em FROM diario WHERE quem = ? AND estado = 'feito' AND em >= ? AND json_valid(volta) AND json_extract(volta, '$.grupo.jid') = ? LIMIT 1")
        .get(quem, new Date(Date.now() - DESCANSO_HORAS * 3600_000).toISOString(), g.jid);
      if (recente) throw new ErroAgente(`Esse destino já foi ajustado há menos de ${DESCANSO_HORAS} horas. Espere para ver o efeito, ou desfaça a mudança anterior.`);
      const paraGrupo = (v: typeof agora) => ({ desconto_min: v.desconto_min, intervalo_envio_min: v.intervalo_min, preco_min: v.preco_min, preco_max: v.preco_max });
      atualizarGrupo(g.jid, Object.fromEntries(Object.entries(paraGrupo(novo)).filter(([k, v]) => paraGrupo(agora)[k as keyof ReturnType<typeof paraGrupo>] !== v)));
      anotar({ quem, fez: `Ajustou ${g.nome}: ${mudou.map((k) => `${LIMITES[k].nome} de ${agora[k]} para ${novo[k]}`).join(", ")}`, porque: texto(a.porque, 300), volta: { grupo: { jid: g.jid, antes: paraGrupo(agora) } } });
      return { ok: true, antes: agora, agora: novo };
    },
  },
  {
    nome: "buscar_na_shopee",
    nivel: "fila",
    descricao: `Pede para o painel procurar um tipo de produto no catálogo da Shopee. Vale ${DIAS_PEDIDA} dias e entra no rodízio de buscas, até ${MAX_PEDIDAS} ao mesmo tempo. As achadas chegam sozinhas nas filas onde combinam. Com acao = parar, tira do rodízio.`,
    campos: { palavra: { type: "string", description: "Tipo de produto, em 1 a 4 palavras. Ex.: arranhador gato." }, acao: { type: "string", description: "buscar (padrão) ou parar.", enum: ["buscar", "parar"] }, porque: PORQUE },
    obrigatorios: ["palavra", "porque"],
    fazer: (a, quem) => {
      const palavra = texto(a.palavra, 80).toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
      if (palavra.length < 3 || palavra.length > 40 || palavra.split(" ").length > 4) throw new ErroAgente("Use de 1 a 4 palavras, com 3 a 40 letras.");
      if (a.acao === "parar") {
        if (!esquecerPalavra(palavra)) return { ok: true, detalhe: "Essa busca não estava no rodízio." };
        anotar({ quem, fez: `Parou de procurar ${palavra} na Shopee`, porque: texto(a.porque, 300) });
        return { ok: true };
      }
      if (palavrasPedidas().some((p) => p.palavra === palavra)) return { ok: true, detalhe: "Já está no rodízio.", buscas: palavrasPedidas() };
      if (!pedirPalavra(palavra)) throw new ErroAgente(`Já tem ${MAX_PEDIDAS} buscas. Pare uma antes.`);
      anotar({ quem, fez: `Pediu para procurar ${palavra} na Shopee`, porque: texto(a.porque, 300), volta: { palavra } });
      return { ok: true, buscas: palavrasPedidas() };
    },
  },
];
