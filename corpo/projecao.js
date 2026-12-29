// Projeção do peito: quanto ele avança além da reta entre o colo e a cintura, lido de um mapa de profundidade.
// Modelo: Depth Anything V2 Small (Apache 2.0), reduzido para 8 bits. Roda fora da página, para não travar os toques.
import * as ort from './ort.mjs';
const N = 518, MEDIA = [0.485, 0.456, 0.406], DESVIO = [0.229, 0.224, 0.225]; let sessao = null;
const guardado = async (nome, conta) => { // o navegador guarda os arquivos para as próximas visitas
  const u = new URL(nome, import.meta.url).href, cofre = await caches.open('br-prof-1').catch(() => null), tem = await cofre?.match(u);
  const r = tem || await fetch(u); if (!r.ok) throw new Error('não consegui baixar o medidor de projeção');
  const l = r.body.getReader(), ps = []; for (;;) { const { done, value } = await l.read(); if (done) break; ps.push(value); if (!tem) conta(value.length); }
  const b = new Blob(ps); if (!tem) await cofre?.put(u, new Response(b)).catch(() => {}); return b;
};
const abrir = () => sessao ??= (async () => {
  let n = 0; const conta = v => { n += v; postMessage({ baixou: n }); }, partes = [];
  for (const f of ['ort-wasm.wasm', 'prof1.bin', 'prof2.bin']) partes.push(await guardado(f, conta));
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = await partes[0].arrayBuffer(); ort.env.wasm.wasmPaths = { mjs: new URL('ort-wasm.mjs', import.meta.url).href };
  return ort.InferenceSession.create(new Uint8Array(await new Blob(partes.slice(1)).arrayBuffer()), { executionProviders: ['wasm'] });
})().catch(e => { sessao = null; throw e; });
export function avanco(D, L) { // D: profundidade N x N (maior = mais perto); L: linhas [[x,y],[x,y]] no mesmo quadrado
  const ler = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 3 || y < 3 || x >= N - 3 || y >= N - 3) return NaN; const v = []; for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) v.push(D[(y + j) * N + x + i]); return v.sort((a, b) => a - b)[12]; };
  const med = v => { v = v.filter(isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; }, meio = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lado = ([a, b]) => med([0.28, 0.72].map(f => ler(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)));
  const P = meio(L.peito), C = meio(L.cintura), Q = meio(L.quadris), topo = [P[0] - (Q[0] - P[0]) * 0.33, P[1] - (Q[1] - P[1]) * 0.33], w = dist(...L.peito);
  const p = lado(L.peito), c = lado(L.cintura), t = med([-0.2, 0.2].map(o => ler(topo[0] + o * w, topo[1]))), f = dist(C, P) / (dist(C, topo) + 1e-6);
  return (p - (f * t + (1 - f) * c)) / Math.abs(med([p, c, lado(L.quadris)]));
}
onmessage = async ({ data: { id, px, linhas } }) => {
  try {
    const s = await abrir(), x = new Float32Array(3 * N * N); for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) x[k * N * N + i] = (px[i * 4 + k] / 255 - MEDIA[k]) / DESVIO[k];
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), v = avanco(r[s.outputNames[0]].data, linhas); postMessage({ id, v: isFinite(v) ? v : null });
  } catch (e) { postMessage({ id, erro: String(e?.message || e) }); }
};
