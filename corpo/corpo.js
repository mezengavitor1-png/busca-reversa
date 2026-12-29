// Compara dois corpos: pose (ângulo dos membros) e proporções (medidas relativas). Não identifica pessoas.
// Entrada: 33 pontos 2D em pixels, 33 pontos 3D em metros (x direita, y para baixo, z para longe) e larguras da silhueta.
function criarCorpo() {
  const AJUSTE = { visivel: 0.5, minOssos: 6, poseBoa: 15, poseOk: 28, corpoBom: 0.12, corpoOk: 0.25 };
  const PAR = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9]; for (let i = 11; i < 33; i += 2) PAR.push(i + 1, i);
  // [de, até]; cada ponta pode ser a média de dois pontos
  const OSSOS = [[[11], [13]], [[13], [15]], [[12], [14]], [[14], [16]], [[23], [25]], [[25], [27]], [[24], [26]], [[26], [28]], [[23, 24], [11, 12]], [[11], [12]], [[23], [24]], [[11, 12], [7, 8]]];
  const MEDIDAS = { ombros: [9], quadril: [10], tronco: [8], braço: [0, 2], antebraço: [1, 3], coxa: [4, 6], canela: [5, 7] };
  const NIVEIS = ['peito', 'cintura', 'quadris'];
  const media = (P, ids, k) => ids.reduce((s, i) => s + (P[i][k] || 0), 0) / ids.length;
  function ossos(P, vis) {
    return OSSOS.map(([a, b]) => { const v = ['x', 'y', 'z'].map(k => media(P, b, k) - media(P, a, k)); return { v, l2: Math.hypot(v[0], v[1]), l3: Math.hypot(...v), ok: Math.min(...a.concat(b).map(i => vis[i])) >= AJUSTE.visivel }; });
  }
  function espelhar(c) { const t = P => PAR.map(i => ({ ...P[i], x: -P[i].x })); return { p2: t(c.p2), p3: t(c.p3), vis: PAR.map(i => c.vis[i]), larg: c.larg }; }
  const grau = c => Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
  // média quadrática: um braço no lugar errado pesa, não se dilui
  function pose(a, b) {
    const A2 = ossos(a.p2, a.vis), B2 = ossos(b.p2, b.vis), A3 = ossos(a.p3, a.vis), B3 = ossos(b.p3, b.vis);
    const us = A2.map((_, i) => i).filter(i => A2[i].ok && B2[i].ok); if (us.length < AJUSTE.minOssos) return null;
    let s = 0, w = 0;
    for (const i of us) { // osso apontado para a câmera tem ângulo 2D instável: pesa pelo quanto aparece no plano
      const p = Math.min(1, Math.min(A3[i].l2 / (A3[i].l3 || 1), B3[i].l2 / (B3[i].l3 || 1)) + 0.1), g = grau((A2[i].v[0] * B2[i].v[0] + A2[i].v[1] * B2[i].v[1]) / (A2[i].l2 * B2[i].l2 || 1));
      s += p * g * g; w += p;
    }
    const e2 = Math.sqrt(s / w); let e3 = 180, giro = 0;
    for (let y = -180; y < 180; y += 5) { // mesma pose vista de outro lado: gira em torno da vertical
      const c = Math.cos(y * Math.PI / 180), n = Math.sin(y * Math.PI / 180); let t = 0;
      for (const i of us) { const u = A3[i].v, v = B3[i].v; t += grau(((c * u[0] + n * u[2]) * v[0] + u[1] * v[1] + (-n * u[0] + c * u[2]) * v[2]) / (A3[i].l3 * B3[i].l3 || 1)) ** 2; }
      const e = Math.sqrt(t / us.length); if (e < e3) { e3 = e; giro = y; }
    }
    return e2 <= e3 * 1.25 ? { erro: e2, giro, vista: 'mesma', ossos: us.length } : { erro: e3 * 1.25, giro, vista: 'outra', ossos: us.length };
  }
  // Para que lado o tronco aponta (graus). Frente e costas têm a mesma largura, por isso módulo 180.
  function lado(c) { const p = c.p3, x = p[11].x - p[12].x + p[23].x - p[24].x, z = p[11].z - p[12].z + p[23].z - p[24].z; return Math.atan2(z, x) * 180 / Math.PI; }
  function proporcoes(a, b) {
    const A = ossos(a.p3, a.vis), B = ossos(b.p3, b.vis), par = [];
    for (const [n, ids] of Object.entries(MEDIDAS)) { const ok = ids.filter(i => A[i].ok && B[i].ok); if (ok.length) par.push([n, ok.reduce((s, i) => s + A[i].l3, 0), ok.reduce((s, i) => s + B[i].l3, 0)]); }
    if (par.length < 3) return null;
    const m = k => par.reduce((s, p) => s + Math.log(p[k]), 0) / par.length, ma = m(1), mb = m(2);
    const d = par.map(([n, x, y]) => [n, (Math.log(y) - mb) - (Math.log(x) - ma), 1]);
    // largura da silhueta só é comparável quando os dois corpos estão de frente para o mesmo lado
    const dif = ((lado(a) - lado(b)) % 180 + 270) % 180 - 90;
    if (Math.abs(dif) <= 30) a.larg?.forEach((x, i) => { const y = b.larg?.[i]; if (x && y) d.push([NIVEIS[i], Math.log(y / x), 1.5]); });
    // poucas medidas = menos certeza: aumenta o erro em vez de fingir precisão
    const folga = d.length < 6 ? 1 + (6 - d.length) * 0.15 : 1;
    return { erro: folga * Math.sqrt(d.reduce((s, x) => s + x[2] * x[1] ** 2, 0) / d.reduce((s, x) => s + x[2], 0)), partes: d.map(([n, v]) => [n, Math.exp(v) - 1]) };
  }
  function comparar(a, b, peso = 0.5) {
    const foco = peso > 0.6 ? 'corpo' : peso < 0.4 ? 'pose' : 'ambos';
    let melhor = null;
    for (const esp of [false, true]) {
      const q = esp ? espelhar(a) : a, p = pose(q, b); if (!p) continue;
      const c = proporcoes(q, b), sp = Math.exp(-((p.erro / 32) ** 2)), sc = c ? Math.exp(-((c.erro / 0.3) ** 2)) : 0.4, nota = foco === 'corpo' ? (c ? sc : 0) : foco === 'pose' ? sp : sp ** (1 - peso) * sc ** peso;
      if (!melhor || nota > melhor.nota + 1e-6) melhor = { nota, pose: p.erro, vista: p.vista, giro: p.giro, ossos: p.ossos, corpo: c?.erro ?? null, partes: c?.partes ?? [], espelhado: esp, nivel: 0 };
    }
    if (melhor) { const m = melhor, A = AJUSTE; // só cobra aquilo que a pessoa pediu para comparar
      const P = foco === 'corpo' ? 2 : m.pose <= A.poseBoa ? 2 : m.pose <= A.poseOk ? 1 : 0, K = foco === 'pose' ? 2 : m.corpo == null ? (foco === 'corpo' ? 0 : 1) : m.corpo <= A.corpoBom ? 2 : m.corpo <= A.corpoOk ? 1 : 0;
      m.nivel = Math.min(P, K); m.foco = foco; }
    return melhor;
  }
  // Larguras da silhueta em 3 alturas do tronco, divididas pelo comprimento do tronco
  function larguras(p2, p3, vis, masc, mw, mh, w, h) {
    if ([11, 12, 23, 24].some(i => vis[i] < AJUSTE.visivel)) return null;
    const o = ossos(p2, vis)[8], o3 = ossos(p3, vis)[8]; if (o3.l2 / o3.l3 < 0.7 || o.l2 < 12) return null; // tronco inclinado para a câmera
    const T = o.l2, ux = -o.v[0] / T, uy = -o.v[1] / T, x0 = media(p2, [11, 12], 'x'), y0 = media(p2, [11, 12], 'y');
    const em = (x, y) => { const i = Math.round(y * mh / h), j = Math.round(x * mw / w); return i >= 0 && j >= 0 && i < mh && j < mw ? masc[i * mw + j] : 0; };
    return [0.3, 0.65, 1].map(t => {
      const cx = x0 + ux * T * t, cy = y0 + uy * T * t; if (em(cx, cy) < 0.5) return null; let l = 0;
      for (const s of [-1, 1]) { let d = 0; while (d < T * 0.7 && em(cx - uy * d * s, cy + ux * d * s) >= 0.5) d += 0.5; if (d >= T * 0.7) return null; l += d; } // braço colado: não dá para medir
      return l / T;
    });
  }
  function montar(lm, wl, masc, mw, mh, w, h) {
    const p2 = lm.map(p => ({ x: p.x * w, y: p.y * h, z: 0 })), p3 = wl.map(p => ({ x: p.x, y: p.y, z: p.z }));
    const vis = lm.map(p => p.x < -0.02 || p.y < -0.02 || p.x > 1.02 || p.y > 1.02 ? 0 : p.visibility ?? 1);
    const vs = p2.filter((_, i) => vis[i] > 0.5), xs = vs.map(p => p.x), ys = vs.map(p => p.y);
    return { p2, p3, vis, larg: masc ? larguras(p2, p3, vis, masc, mw, mh, w, h) : null, caixa: vs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 0, 0] };
  }
  // Leva o esqueleto da busca para cima do corpo achado: translação + escala (+ espelho), sem girar
  function sobrepor(a, b, esp) {
    const q = esp ? espelhar(a) : a, us = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].filter(i => q.vis[i] > 0.5 && b.vis[i] > 0.5); if (!us.length) return null;
    const m = (P, k) => us.reduce((s, i) => s + P[i][k], 0) / us.length, ax = m(q.p2, 'x'), ay = m(q.p2, 'y'), bx = m(b.p2, 'x'), by = m(b.p2, 'y');
    let n = 0, d = 0; for (const i of us) { const x = q.p2[i].x - ax, y = q.p2[i].y - ay; n += x * (b.p2[i].x - bx) + y * (b.p2[i].y - by); d += x * x + y * y; }
    const s = Math.max(n / (d || 1), 0.05); return { ...q, p2: q.p2.map(p => ({ x: (p.x - ax) * s + bx, y: (p.y - ay) * s + by })) };
  }
  return { AJUSTE, OSSOS, comparar, montar, sobrepor, espelhar };
}
if (typeof module !== 'undefined') module.exports = criarCorpo;
