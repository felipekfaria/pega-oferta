// O que pedir ao catalogo da Shopee em cada rodada. Sem banco e sem rede: da para testar.
// So os destaques (a busca sem palavra) mudam pouco: depois de lidos, quase tudo volta repetido.

const PALAVRAS: Record<string, string[]> = {
  casa: ["air fryer", "panela antiaderente", "jogo de cama", "organizador cozinha", "garrafa termica", "aspirador", "toalha de banho", "luminaria led", "potes hermeticos", "tapete sala"],
  beleza: ["perfume", "protetor solar", "serum facial", "kit skincare", "secador de cabelo", "maquiagem kit", "hidratante corporal", "shampoo"],
  moda: ["vestido feminino", "tenis masculino", "tenis feminino", "bolsa feminina", "kit camiseta masculina", "conjunto fitness", "calca jeans", "relogio feminino"],
  tech: ["fone bluetooth", "smartwatch", "teclado mecanico", "caixa de som bluetooth", "power bank", "mouse sem fio", "carregador turbo", "ssd"],
  celulares: ["smartphone", "capa celular", "pelicula celular", "suporte celular"],
  games: ["controle sem fio", "headset gamer", "cadeira gamer", "mouse gamer"],
  fitness: ["whey protein", "creatina", "halteres", "elastico treino", "garrafa academia"],
  bebes: ["fralda", "mochila maternidade", "roupa bebe kit", "brinquedo bebe"],
  brinquedos: ["brinquedo infantil", "blocos de montar", "boneca", "jogo de tabuleiro"],
  pet: ["racao cachorro", "racao gato", "areia para gato", "brinquedo para cachorro", "caminha pet", "arranhador gato", "coleira cachorro", "fonte bebedouro gato", "tapete higienico", "petisco cachorro"],
  mercado: ["cafe em graos", "chocolate", "kit limpeza", "sabao liquido"],
  ferramentas: ["parafusadeira", "kit ferramentas", "furadeira", "lampada led", "trena"],
  auto: ["acessorios carro", "capa banco carro", "aspirador automotivo", "suporte veicular"],
  livros: ["livro", "box livros"],
};
const GERAIS = ["casa", "beleza", "moda", "tech"];
/** Uma palavra de cada nicho por vez, para uma rodada nao ser inteira do mesmo assunto. */
function intercalar(nichos: string[]): string[] {
  const listas = nichos.map((n) => PALAVRAS[n] || []);
  const maior = Math.max(0, ...listas.map((l) => l.length));
  return Array.from({ length: maior }, (_, i) => listas.map((l) => l[i]).filter(Boolean)).flat();
}
const TODAS = intercalar([...GERAIS, ...Object.keys(PALAVRAS).filter((n) => !GERAIS.includes(n))]);

export interface BuscaShopee {
  /** "" = os destaques do catalogo. */
  palavra: string;
  /** 1 relevancia, 2 mais vendidos, 5 maior comissao. */
  ordem: 1 | 2 | 5;
  pagina: number;
  /** Para quem e: grupos de todos os assuntos, grupos de nicho ou o que o agente pediu. */
  para?: "geral" | "nicho" | "pedida";
}

const PAGINAS_DESTAQUE = 18;

/**
 * As buscas da rodada `vez` (0, 1, 2...): os destaques, duas palavras gerais e, se algum grupo so aceita certos
 * nichos, mais uma so para eles. O que o agente pediu tambem ganha uma. Quando as palavras acabam, muda a ordem, e depois a pagina.
 */
export function buscasDaRodada(vez: number, nichosDosGrupos: string[] = [], pedidas: string[] = []): BuscaShopee[] {
  const palavra = (lista: string[], i: number): BuscaShopee => {
    const volta = Math.floor(i / lista.length);
    return { palavra: lista[i % lista.length], ordem: ([2, 5, 1] as const)[volta % 3], pagina: 1 + (Math.floor(volta / 3) % 3) };
  };
  const daCasa = intercalar([...new Set(nichosDosGrupos)]);
  return [
    { palavra: "", ordem: 2, pagina: 1 + (vez % PAGINAS_DESTAQUE) },
    palavra(TODAS, vez * 2),
    palavra(TODAS, vez * 2 + 1),
    ...(daCasa.length ? [{ ...palavra(daCasa, vez), para: "nicho" as const }] : []),
    ...(pedidas.length ? [{ ...palavra(pedidas, vez), para: "pedida" as const }] : []),
  ];
}

/** Uma busca com problema derruba a chamada inteira: ai vale perguntar uma por uma. Limite, rede e chave errada nao melhoram assim. */
export const recusouABusca = (erro: string) => !/10030|10020|rate|timeout|abort|fetch|network|signature|credential|configurados|respondeu/i.test(erro);

const CAMPOS = "itemId productName price priceDiscountRate imageUrl offerLink productLink shopName";

export function consultaDasBuscas(buscas: BuscaShopee[]): string {
  return `query {\n${buscas
    .map((b, i) => `b${i}: productOfferV2(${b.palavra ? `keyword: ${JSON.stringify(b.palavra)}, sortType: ${b.ordem}, ` : ""}page: ${b.pagina}, limit: 50) { nodes { ${CAMPOS}${b.palavra ? " ratingStar" : ""} } }`)
    .join("\n")}\n}`;
}

/** Uma de cada busca por vez, sem repetir produto. */
export function misturar<T extends { itemId: string | number }>(listas: T[][]): T[] {
  const vistos = new Set<string>();
  const saida: T[] = [];
  for (let i = 0; i < Math.max(0, ...listas.map((l) => l.length)); i++) {
    for (const l of listas) {
      const n = l[i];
      if (!n || vistos.has(String(n.itemId))) continue;
      vistos.add(String(n.itemId));
      saida.push(n);
    }
  }
  return saida;
}

export const DESCONTO_MIN = 15;
export const AVALIACAO_MIN = 4.3;
/** Achada por palavra vem de tudo: so interessa com desconto e bem avaliada. Sem avaliacao informada, passa. */
export const valeAPena = (n: { priceDiscountRate?: number | string; ratingStar?: string }) => {
  const nota = Number(n.ratingStar) || 0;
  return Number(n.priceDiscountRate) >= DESCONTO_MIN && (nota === 0 || nota >= AVALIACAO_MIN);
};

/** Por rodada de 15 min, e quanto pode ficar esperando na fila: a Shopee nao pode tomar o lugar das outras lojas. */
export const NOVAS_POR_RODADA = 6;
export const MAX_NA_FILA = 15;
/** De cada busca, para nao chegar tudo do mesmo assunto. */
export const NOVAS_POR_BUSCA = 2;
/** Grupo de nicho tem a conta dele: a fila cheia dos outros nao pode deixar ele sem oferta. */
export function podeEntrar(para: BuscaShopee["para"], naFila: { geral: number; nicho: number }): boolean {
  if (para === "nicho") return naFila.nicho < MAX_NA_FILA;
  if (para === "pedida") return Math.min(naFila.geral, naFila.nicho) < MAX_NA_FILA;
  return naFila.geral < MAX_NA_FILA;
}
