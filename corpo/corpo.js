// Compara dois corpos: pose (ângulo dos membros) e proporções (medidas relativas). Não identifica pessoas.
// Entrada: 33 pontos 2D em pixels, 33 pontos 3D em metros (x direita, y para baixo, z para longe) e larguras da silhueta.
function criarCorpo() {
  const AJUSTE = { visivel: 0.5, minOssos: 6, poseBoa: 15, poseOk: 28, corpoBom: 0.065, corpoOk: 0.1, piorBom: 0.1, piorOk: 0.18, minNiveis: 5, focoMax: 0.12 };
  const PAR = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9]; for (let i = 11; i < 33; i += 2) PAR.push(i + 1, i);
  // [de, até]; cada ponta pode ser a média de dois pontos
  const OSSOS = [[[11], [13]], [[13], [15]], [[12], [14]], [[14], [16]], [[23], [25]], [[25], [27]], [[24], [26]], [[26], [28]], [[23, 24], [11, 12]], [[11], [12]], [[23], [24]], [[11, 12], [7, 8]]];
  const MEDIDAS = { ombros: [9], quadril: [10], tronco: [8], braço: [0, 2], antebraço: [1, 3], coxa: [4, 6], canela: [5, 7] };
  // Contorno medido em 11 alturas, dos ombros (0) ao quadril (1) e pouco abaixo, mais o meio das coxas
  const ALTURAS = [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05, 1.15];
  const FAIXAS = { peito: [0, 3], cintura: [3, 7], quadris: [7, 11] };
  const MEMBROS = { coxas: [11, 12], braços: [13, 14], antebraços: [15, 16], panturrilhas: [17, 18] };
  const media = (P, ids, k) => ids.reduce((s, i) => s + (P[i][k] || 0), 0) / ids.length;
  function ossos(P, vis) {
    return OSSOS.map(([a, b]) => { const v = ['x', 'y', 'z'].map(k => media(P, b, k) - media(P, a, k)); return { v, l2: Math.hypot(v[0], v[1]), l3: Math.hypot(...v), ok: Math.min(...a.concat(b).map(i => vis[i])) >= AJUSTE.visivel }; });
  }
  function espelhar(c) { const t = P => PAR.map(i => ({ ...P[i], x: -P[i].x })); return { p2: t(c.p2), p3: t(c.p3), vis: PAR.map(i => c.vis[i]), inst: c.inst, larg: c.larg && c.larg.map((v, i) => i < 11 ? v : c.larg[i % 2 ? i + 1 : i - 1]) }; }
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
  function proporcoes(a, b, foco) {
    const A = ossos(a.p3, a.vis), B = ossos(b.p3, b.vis), par = [];
    for (const [n, ids] of Object.entries(MEDIDAS)) { const ok = ids.filter(i => A[i].ok && B[i].ok); if (ok.length) par.push([n, ok.reduce((s, i) => s + A[i].l3, 0), ok.reduce((s, i) => s + B[i].l3, 0)]); }
    if (par.length < 3) return null;
    const m = k => par.reduce((s, p) => s + Math.log(p[k]), 0) / par.length, ma = m(1), mb = m(2);
    const os = par.map(([n, x, y]) => [n, (Math.log(y) - mb) - (Math.log(x) - ma)]);
    // o detector de esqueleto "adivinha" ossos perto da média das pessoas: serve de apoio, não de prova
    const so = os.filter(x => x[0] !== 'antebraço'), eOsso = Math.sqrt(so.reduce((s, x) => s + x[1] ** 2, 0) / so.length);
    const partes = os.map(([n, v]) => [n, Math.exp(v) - 1]), dif = ((lado(a) - lado(b)) % 180 + 270) % 180 - 90;
    const cm = a.larg && b.larg && Math.abs(dif) <= 30 ? a.larg.map((x, i) => x && b.larg[i] ? Math.log(b.larg[i] / x) : null) : [], us = cm.filter((v, i) => v != null && i < 11);
    if (us.length < AJUSTE.minNiveis) return { erro: Math.max(0.16, eOsso * 1.5), silhueta: false, partes };
    // largura = mais magro ou mais largo no todo; forma = curva do contorno (cintura em relação a peito e quadril)
    const largura = us.reduce((s, v) => s + v, 0) / us.length, forma = Math.sqrt(us.reduce((s, v) => s + (v - largura) ** 2, 0) / us.length); let pior = 0;
    for (const [n, [i, j]] of Object.entries(FAIXAS)) { const v = cm.slice(i, j).filter(x => x != null); if (!v.length) continue; const t = v.reduce((s, x) => s + x, 0) / v.length; partes.push([n, Math.exp(t) - 1]); pior = Math.max(pior, Math.abs(t)); }
    // membros são quase redondos: a grossura vale de qualquer ângulo, e mostra o volume que o tronco sozinho não mostra
    let sm = 0, nm = 0; const grosso = (l, ids) => { const v = ids.map(i => l[i]).filter(x => x); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    for (const [n, ids] of Object.entries(MEMBROS)) { const x = grosso(a.larg, ids), y = grosso(b.larg, ids); if (!x) continue; nm++; if (!y) { sm += 0.12 ** 2; continue; } const t = Math.log(y / x); partes.push([n, y / x - 1]); sm += Math.min(0.4, Math.abs(t)) ** 2; }
    const membros = nm ? Math.sqrt(sm / nm) : 0;
    const inst = b.inst || 0; // incerteza só da pessoa achada: a do frame buscado é igual para todos e não separa ninguém
    const alvos = foco.map(n => partes.find(p => p[0] === n)).map(p => p ? Math.log(1 + p[1]) : null), falta = alvos.includes(null), extra = alvos.length ? alvos.reduce((s, t) => s + (t ?? 0.15) ** 2, 0) / alvos.length : 0; // dimensões escolhidas pela pessoa
    return { inst, niveis: us.length, erro: Math.sqrt((0.5 * inst) ** 2 + 0.55 * (1.4 * forma) ** 2 + 0.3 * largura ** 2 + 0.15 * eOsso ** 2 + 0.15 * membros ** 2 + 0.6 * extra), membros, semPernas: !grosso(a.larg, MEMBROS.coxas), semProva: !!grosso(a.larg, MEMBROS.coxas) && !grosso(b.larg, MEMBROS.coxas), focoOk: !falta && alvos.every(t => Math.abs(t) <= AJUSTE.focoMax), silhueta: true, forma, largura, pior, partes };
  }
  function comparar(a, b, peso = 0.5, dims = []) {
    const foco = peso > 0.6 ? 'corpo' : peso < 0.4 ? 'pose' : 'ambos';
    let melhor = null;
    for (const esp of [false, true]) {
      const q = esp ? espelhar(a) : a, p = pose(q, b); if (!p) continue;
      const c = proporcoes(q, b, dims), sp = Math.exp(-((p.erro / 32) ** 2)), sc = c ? Math.exp(-((c.erro / 0.2) ** 2)) : 0.4, nota = foco === 'corpo' ? (c ? sc * (c.silhueta ? 1 : 0.5) : 0) : foco === 'pose' ? sp : sp ** (1 - peso) * sc ** peso;
      if (!melhor || nota > melhor.nota + 1e-6) melhor = { nota, focoOk: c?.focoOk !== false, silhueta: !!c?.silhueta, pior: c?.pior ?? null, inst: c?.inst ?? null, niveis: c?.niveis ?? 0, membros: c?.membros ?? null, semPernas: !!c?.semPernas, semProva: !!c?.semProva, forma: c?.forma ?? null, largura: c?.largura ?? null, pose: p.erro, vista: p.vista, giro: p.giro, ossos: p.ossos, corpo: c?.erro ?? null, partes: c?.partes ?? [], espelhado: esp, nivel: 0 };
    }
    if (melhor) { const m = melhor, A = AJUSTE; // só cobra aquilo que a pessoa pediu para comparar
      const P = foco === 'corpo' ? 2 : m.pose <= A.poseBoa ? 2 : m.pose <= A.poseOk ? 1 : 0, K = foco === 'pose' ? 2 : m.corpo == null ? (foco === 'corpo' ? 0 : 1) : !m.silhueta ? (foco === 'corpo' ? 0 : 1) : m.corpo <= A.corpoBom && m.pior <= A.piorBom ? 2 : m.corpo <= A.corpoOk && m.pior <= A.piorOk ? 1 : 0;
      if (foco === 'corpo' && m.semPernas) m.nivelMax = 1; // só com o tronco não dá para afirmar que o corpo é parecido
      m.nivel = m.focoOk || foco === 'pose' ? Math.min(P, K, m.nivelMax ?? 2) : 0; m.foco = foco; }
    return melhor;
  }
  // Junta duas medidas da mesma pessoa (normal e espelhada). 'inst' = quanto elas discordam entre si.
  function unir(a, b) {
    if (!a.larg || !b.larg) return a.larg ? { ...a, inst: 0.06 } : { ...a, larg: b.larg, inst: 0.06 };
    let s = 0, n = 0; const larg = a.larg.map((x, i) => { const y = b.larg[i]; if (x && y) { if (i < 11) { s += Math.log(x / y) ** 2; n++; } return Math.sqrt(x * y); } return x || y || null; });
    return { ...a, larg, inst: n ? Math.sqrt(s / n) : 0.06 };
  }
  function noSegmento(x, y, a, b) { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); }
  // Larguras da silhueta divididas pelo comprimento real do tronco. Lado coberto pelo braço usa o outro lado.
  function larguras(p2, p3, vis, masc, mw, mh, w, h) {
    if ([11, 12, 23, 24].some(i => vis[i] < AJUSTE.visivel)) return null;
    const o = ossos(p2, vis)[8], o3 = ossos(p3, vis)[8], enc = o3.l2 / o3.l3; if (enc < 0.7 || o.l2 < 12) return null; // tronco inclinado para a câmera
    const T = o.l2, R = T / enc, ux = -o.v[0] / T, uy = -o.v[1] / T, x0 = media(p2, [11, 12], 'x'), y0 = media(p2, [11, 12], 'y');
    const em = (x, y) => { const i = Math.round(y * mh / h), j = Math.round(x * mw / w); return i >= 0 && j >= 0 && i < mh && j < mw && masc[i * mw + j] >= 0.5; };
    const bracos = [[11, 13], [13, 15], [12, 14], [14, 16], [15, 19], [16, 20]].filter(s => s.every(i => vis[i] >= 0.3));
    const anda = (cx, cy, nx, ny, max, outros) => { let d = 0; while (d < max && em(cx + nx * d, cy + ny * d)) d += 0.5; if (d >= max) return null; const x = cx + nx * d, y = cy + ny * d; if (x < 2 || y < 2 || x > w - 3 || y > h - 3) return null; return outros.some(([a, b]) => noSegmento(x, y, p2[a], p2[b]) < 0.13 * T) ? null : d; };
    const mede = (cx, cy, nx, ny, max, outros) => { if (!em(cx, cy)) return null; const e = anda(cx, cy, -nx, -ny, max, outros), f = anda(cx, cy, nx, ny, max, outros); return e == null && f == null ? null : (e == null ? 2 * f : f == null ? 2 * e : e + f) / R; };
    const cru = ALTURAS.map(t => mede(x0 + ux * T * t, y0 + uy * T * t, -uy, ux, T * 0.8, t > 0.3 ? bracos : bracos.filter(s => s[0] > 12)));
    // mediana de 3 alturas vizinhas: um degrau isolado (axila, dobra da roupa) não vira medida
    const l = cru.map((v, i) => { if (v == null) return null; const z = [cru[i - 1], v, cru[i + 1]].filter(x => x != null).sort((a, b) => a - b); return z.length === 3 ? z[1] : v; });
    // Membros: grossura em 3 pontos, exigindo borda dos dois lados do osso (encostado no tronco ou na outra perna não conta).
    // Ordem: coxas, braços, antebraços, panturrilhas, sempre esquerdo e direito.
    for (const [q, j, max] of [[23, 25, 0.45], [24, 26, 0.45], [11, 13, 0.3], [12, 14, 0.3], [13, 15, 0.25], [14, 16, 0.25], [25, 27, 0.3], [26, 28, 0.3]]) {
      const dx = p2[j].x - p2[q].x, dy = p2[j].y - p2[q].y, n = Math.hypot(dx, dy) || 1; if (vis[q] < AJUSTE.visivel || vis[j] < AJUSTE.visivel || n < 0.25 * T) { l.push(null); continue; }
      const v = [0.4, 0.55, 0.7].map(t => { const x = p2[q].x + dx * t, y = p2[q].y + dy * t; if (!em(x, y)) return null; const e = anda(x, y, dy / n, -dx / n, T * max, []), f = anda(x, y, -dy / n, dx / n, T * max, []); return e == null || f == null || Math.max(e, f) > 3 * Math.min(e, f) + 1 ? null : (e + f) / R; }).filter(x => x).sort((a, b) => a - b);
      l.push(v.length < 2 ? null : v.length === 3 ? v[1] : (v[0] + v[1]) / 2);
    }
    // manga larga ou mão no corpo: antebraço quase tão grosso quanto o braço, ou um lado muito maior que o outro, não é medida do corpo
    // axila: o braço colado ao tronco vira "peito" enorme, com um degrau logo abaixo
    if (l[3]) { if (l[1] > 1.45 * l[3]) l[1] = null; if (l[2] > 1.3 * l[3]) l[2] = null; if (l[1] == null && l[2] == null && l[0] > 1.6 * l[3]) l[0] = null; }
    // coxa quase da largura do quadril são as duas pernas juntas ou uma saia
    const qd = Math.max(0, ...l.slice(7, 11).filter(x => x)); for (const i of [11, 12]) if (l[i] && qd && l[i] > 0.75 * qd) l[i] = null;
    for (const i of [15, 16]) if (l[i] > 0.25 && !l[i - 2]) l[i] = null;
    for (const [a, b] of [[15, 13], [16, 14]]) if (l[a] && l[b] && l[a] > 0.95 * l[b]) l[a] = null;
    for (const i of [11, 13, 15, 17]) if (l[i] && l[i + 1] && Math.abs(Math.log(l[i] / l[i + 1])) > 0.35) l[l[i] > l[i + 1] ? i : i + 1] = null;
    return l;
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
  return { AJUSTE, OSSOS, comparar, unir, montar, sobrepor, espelhar };
}
if (typeof module !== 'undefined') module.exports = criarCorpo;
