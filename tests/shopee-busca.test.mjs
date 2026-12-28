// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscasDaRodada, consultaDasBuscas, misturar, recusouABusca, valeAPena } from "../src/lib/shopee-busca.ts";

test("cada rodada busca coisa diferente e nao se repete por dias", () => {
  const vistas = new Set();
  for (let v = 0; v < 96; v++) for (const b of buscasDaRodada(v).slice(1)) vistas.add(JSON.stringify(b));
  assert.equal(vistas.size, 192);
});

test("grupo de nicho ganha uma busca so dele", () => {
  assert.equal(buscasDaRodada(3).length, 3);
  const b = buscasDaRodada(0, ["pet", "pet"]);
  assert.equal(b.length, 4);
  assert.match(b[3].palavra, /racao/);
  assert.equal(buscasDaRodada(0, ["nicho-que-nao-existe"]).length, 3);
});

test("a consulta leva palavra, ordem e pagina; destaque vai sem palavra", () => {
  const q = consultaDasBuscas([{ palavra: "", ordem: 2, pagina: 4 }, { palavra: 'fone "x"', ordem: 5, pagina: 1 }]);
  assert.match(q, /b0: productOfferV2\(page: 4, limit: 50\)/);
  assert.match(q, /b1: productOfferV2\(keyword: "fone \\"x\\"", sortType: 5, page: 1, limit: 50\)/);
});

test("mistura as buscas sem repetir produto", () => {
  assert.deepEqual(misturar([[{ itemId: 1 }, { itemId: 2 }], [{ itemId: "1" }, { itemId: 3 }], []]).map((n) => n.itemId), [1, 2, 3]);
});

test("achada por palavra precisa de desconto e boa avaliacao", () => {
  assert.equal(valeAPena({ priceDiscountRate: 20, ratingStar: "4.8" }), true);
  assert.equal(valeAPena({ priceDiscountRate: 5, ratingStar: "4.8" }), false);
  assert.equal(valeAPena({ priceDiscountRate: 40, ratingStar: "3.9" }), false);
  assert.equal(valeAPena({ priceDiscountRate: 40 }), true);
});

test("so pergunta uma por uma quando o erro e de alguma busca", () => {
  assert.equal(recusouABusca("error [11001]: Params Error"), true);
  assert.equal(recusouABusca("error [10000]: System Error"), true);
  assert.equal(recusouABusca("error [10030]: Rate limit exceeded"), false);
  assert.equal(recusouABusca("Shopee respondeu 502."), false);
});

test("o que o agente pediu entra em toda rodada", () => {
  for (const v of [0, 7, 90]) assert.equal(buscasDaRodada(v, [], ["cama elastica"]).at(-1).palavra, "cama elastica");
});
