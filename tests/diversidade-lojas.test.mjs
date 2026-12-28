// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { selecionarFilaComDiversidade, seriaDemais } from "../src/lib/diversidade-lojas.ts";

const de = (loja, n, extra = {}) => Array.from({ length: n }, (_, i) => ({ oferta_id: `${loja}${i}`, loja, criado_em: `2026-12-09T${10 + i}:00:00.000Z`, nota: 50, ...extra }));
const lojas = (ids) => ids.map((id) => id.replace(/\d+$/, ""));
/** Maior sequencia da mesma loja. */
const maior = (l) => l.reduce((r, x, i) => { const n = x === l[i - 1] ? r.n + 1 : 1; return { n, m: Math.max(r.m, n) }; }, { n: 0, m: 0 }).m;

test("prioriza a loja que menos apareceu nos ultimos envios", () => {
  const fila = [...de("ml", 2), ...de("shopee", 1), ...de("amazon", 1)];
  assert.deepEqual(lojas(selecionarFilaComDiversidade(fila, ["ml", "amazon", "ml"], 1)), ["shopee"]);
});

test("intercala as tres lojas", () => {
  const r = lojas(selecionarFilaComDiversidade([...de("shopee", 9), ...de("ml", 9), ...de("amazon", 9)], [], 27));
  assert.equal(maior(r), 1);
});

test("nunca passa de duas seguidas, nem com nota alta", () => {
  const fila = [...de("shopee", 10, { nota: 95 }), ...de("ml", 5), ...de("amazon", 5)];
  assert.ok(maior(lojas(selecionarFilaComDiversidade(fila, [], 14))) <= 2);
});

test("loja que ficou para tras nao dispara varias seguidas", () => {
  const fila = [...de("shopee", 10), ...de("ml", 10), ...de("amazon", 10)];
  assert.ok(maior(lojas(selecionarFilaComDiversidade(fila, ["ml", "amazon", "ml", "amazon", "ml", "amazon"], 10))) <= 2);
});

test("quem passou na frente sai antes, mas respeita as duas seguidas", () => {
  const fila = [...de("ml", 3), ...de("shopee", 5, { vez: 0 })];
  assert.deepEqual(lojas(selecionarFilaComDiversidade(fila, [], 6)), ["shopee", "shopee", "ml", "shopee", "shopee", "ml"]);
  assert.deepEqual(lojas(selecionarFilaComDiversidade(fila, ["shopee", "shopee"], 2)), ["ml", "shopee"]);
});

test("nas redes segue a ordem da nota, com o mesmo limite", () => {
  const fila = [...de("shopee", 4), ...de("amazon", 1)];
  assert.deepEqual(selecionarFilaComDiversidade(fila, [], 5, true), ["shopee0", "shopee1", "amazon0", "shopee2", "shopee3"]);
});

test("so uma loja na fila: a lista continua, e da para saber que passou do limite", () => {
  assert.equal(selecionarFilaComDiversidade(de("ml", 3), ["ml", "ml"], 3).length, 3);
  assert.equal(seriaDemais("ml", ["amazon", "ml", "ml"]), true);
  assert.equal(seriaDemais("ml", ["ml", "ml", "amazon"]), false);
  assert.equal(seriaDemais("ml", ["ml"]), false);
});
