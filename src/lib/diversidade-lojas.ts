export interface OfertaFilaDiversa {
  oferta_id: string;
  loja: string;
  criado_em: string;
  /** Nota 0-100 (ver nota-oferta.ts): oferta muito boa pode furar a fila da própria loja. */
  nota: number;
  /** 0 = passaram na frente, 1 = normal (padrão), 2 = já falhou aqui e fica por último. */
  vez?: 0 | 1 | 2;
}

/** Quantas ofertas da mesma loja podem sair em seguida num destino. */
export const MAX_SEGUIDAS = 2;
/** Quantos envios recentes contam para equilibrar as lojas. */
export const ENVIOS_QUE_CONTAM = 6;

/** Mandar mais uma dessa loja passaria do limite? `ultimas` vai da mais antiga para a mais nova. */
export const seriaDemais = (loja: string, ultimas: string[]) => ultimas.length >= MAX_SEGUIDAS && ultimas.slice(-MAX_SEGUIDAS).every((l) => l === loja);

/** Quanto uma nota alta "desconta" da contagem da loja, pra furar a fila quando a oferta é muito boa. */
function bonusDaNota(nota: number): number {
  if (nota >= 80) return 1.5;
  if (nota >= 60) return 0.5;
  return 0;
}

/**
 * A ordem de saída. Nunca mais de duas seguidas da mesma loja, enquanto houver outra na fila: vale também para quem passou
 * na frente. Dentro disso, escolhe a loja que menos apareceu nos últimos envios e, no empate, a melhor nota e a mais nova.
 * Conta os últimos envios, e não o dia: contando o dia, a loja que ficou para trás mandava várias seguidas para alcançar.
 * Com naOrdem, respeita a ordem em que a fila veio (nas redes ela já vem pela nota).
 */
export function selecionarFilaComDiversidade(fila: OfertaFilaDiversa[], ultimas: string[], quantidade: number, naOrdem = false): string[] {
  const restantes = [...fila];
  const lojas = [...ultimas];
  const ids: string[] = [];
  while (ids.length < quantidade && restantes.length) {
    const recentes = lojas.slice(-ENVIOS_QUE_CONTAM);
    const chave = (o: OfertaFilaDiversa) => [
      Number(seriaDemais(o.loja, lojas)),
      o.vez ?? 1,
      naOrdem || (o.vez ?? 1) !== 1 ? 0 : recentes.filter((l) => l === o.loja).length - bonusDaNota(o.nota),
    ];
    const antes = (a: OfertaFilaDiversa, b: OfertaFilaDiversa) => {
      const [x, y] = [chave(a), chave(b)];
      const i = x.findIndex((v, k) => v !== y[k]);
      if (i >= 0) return x[i] < y[i];
      if (naOrdem || (a.vez ?? 1) !== 1) return false;
      return a.nota > b.nota || (a.nota === b.nota && a.criado_em > b.criado_em);
    };
    let melhor = 0;
    for (let i = 1; i < restantes.length; i++) if (antes(restantes[i], restantes[melhor])) melhor = i;
    const [oferta] = restantes.splice(melhor, 1);
    ids.push(oferta.oferta_id);
    lojas.push(oferta.loja);
  }
  return ids;
}
