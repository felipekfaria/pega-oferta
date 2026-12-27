export interface OfertaFilaDiversa {
  oferta_id: string;
  loja: string;
  criado_em: string;
  /** Nota 0-100 (ver nota-oferta.ts): oferta muito boa pode furar a fila da própria loja. */
  nota: number;
}

/** Quanto uma nota alta "desconta" da contagem da loja, pra furar a fila quando a oferta é muito boa. */
function bonusDaNota(nota: number): number {
  if (nota >= 80) return 1.5;
  if (nota >= 60) return 0.5;
  return 0;
}

/**
 * Equilibra as lojas que o grupo aceitou sem criar uma cota fixa: escolhe primeiro a loja que
 * menos apareceu hoje e, em caso de empate, a oferta mais nova. Ofertas muito boas (nota alta)
 * ganham um bônus que deixa elas furarem um pouco a fila da própria loja, sem quebrar o
 * intercalamento geral. Se uma loja ficar sem oferta valida, as demais continuam saindo normalmente.
 */
export function selecionarFilaComDiversidade(
  fila: OfertaFilaDiversa[],
  enviadosHoje: Readonly<Record<string, number>>,
  quantidade: number
): string[] {
  const restantes = [...fila];
  const contagem = new Map(Object.entries(enviadosHoje).map(([loja, total]) => [loja, Number(total) || 0]));
  const ids: string[] = [];

  const custo = (o: OfertaFilaDiversa) => (contagem.get(o.loja) || 0) - bonusDaNota(o.nota);

  while (ids.length < quantidade && restantes.length) {
    let melhor = 0;
    for (let i = 1; i < restantes.length; i++) {
      const atual = restantes[i];
      const escolhido = restantes[melhor];
      const custoAtual = custo(atual);
      const custoEscolhido = custo(escolhido);
      if (
        custoAtual < custoEscolhido ||
        (custoAtual === custoEscolhido &&
          (atual.nota > escolhido.nota || (atual.nota === escolhido.nota && atual.criado_em > escolhido.criado_em)))
      ) {
        melhor = i;
      }
    }
    const [oferta] = restantes.splice(melhor, 1);
    ids.push(oferta.oferta_id);
    contagem.set(oferta.loja, (contagem.get(oferta.loja) || 0) + 1);
  }

  return ids;
}
