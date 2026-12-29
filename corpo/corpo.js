// Compara a proporção de dois corpos: relação entre peito, cintura e quadril. A pose não conta. Não identifica pessoas.
// Entrada: 33 pontos 2D em pixels, 33 pontos 3D em metros (x direita, y para baixo, z para longe) e larguras da silhueta.
function criarCorpo() {
  const AJUSTE = { visivel: 0.5, bom: 0.06, ok: 0.09 };
  const PAR = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9]; for (let i = 11; i < 33; i += 2) PAR.push(i + 1, i);
  // [de, até]; cada ponta pode ser a média de dois pontos
  const OSSOS = [[[11], [13]], [[13], [15]], [[12], [14]], [[14], [16]], [[23], [25]], [[25], [27]], [[24], [26]], [[26], [28]], [[23, 24], [11, 12]], [[11], [12]], [[23], [24]], [[11, 12], [7, 8]]];
  // Contorno medido em 11 alturas, dos ombros (0) ao quadril (1) e pouco abaixo, mais o meio das coxas
  const ALTURAS = [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05, 1.15];
  const media = (P, ids, k) => ids.reduce((s, i) => s + (P[i][k] || 0), 0) / ids.length;
  function ossos(P, vis) {
    return OSSOS.map(([a, b]) => { const v = ['x', 'y', 'z'].map(k => media(P, b, k) - media(P, a, k)); return { v, l2: Math.hypot(v[0], v[1]), l3: Math.hypot(...v), ok: Math.min(...a.concat(b).map(i => vis[i])) >= AJUSTE.visivel }; });
  }
  function espelhar(c) { const t = P => PAR.map(i => ({ ...P[i], x: -P[i].x })); return { p2: t(c.p2), p3: t(c.p3), vis: PAR.map(i => c.vis[i]), inst: c.inst, enc: c.enc, lin: c.lin?.map(v => v == null ? null : -v), larg: c.larg && c.larg.map((v, i) => i < 11 ? v : c.larg[i % 2 ? i + 1 : i - 1]) }; }
  const grau = c => Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
  // Para que lado o tronco aponta (graus). Frente e costas têm a mesma largura, por isso módulo 180.
  function lado(c) { const p = c.p3, x = p[11].x - p[12].x + p[23].x - p[24].x, z = p[11].z - p[12].z + p[23].z - p[24].z; return Math.atan2(z, x) * 180 / Math.PI; }
  // Perna aberta alarga a silhueta abaixo do quadril: aí a linha seria das coxas, não do quadril
  function abertas(c) {
    const o = ossos(c.p2, c.vis)[8], T = o.l2;
    return [[23, 25], [24, 26]].some(([q, j]) => { if (c.vis[j] < 0.3) return false; const x = c.p2[j].x - c.p2[q].x, y = c.p2[j].y - c.p2[q].y; return (x * -o.v[0] + y * -o.v[1]) / (T * (Math.hypot(x, y) || 1)) < 0.87; }); // mais de 30 graus fora do eixo do tronco
  }
  // Três linhas do tronco: peito (abaixo da axila), cintura (o ponto mais estreito) e quadril (o mais largo)
  function linhas(c) {
    const l = c.larg || [], r = {};
    const pega = (i, j, qual) => { const v = l.slice(i, j).map((x, k) => [x, i + k]).filter(x => x[0]).sort((x, y) => x[0] - y[0]); return v.length ? v[qual === 'meio' ? v.length >> 1 : qual === 'menor' ? 0 : v.length - 1] : null; };
    for (const [n, i, j, q] of [['peito', 1, 4, 'meio'], ['cintura', 3, 7, 'menor'], ['quadris', 7, abertas(c) ? 9 : 11, 'maior']]) { const m = pega(i, j, q); if (m) r[n] = { v: m[0], i: m[1] }; }
    // linha posicionada à mão vale mais que a medida automática
    for (const [n, [a, b]] of Object.entries(c.man || {})) r[n] = { v: Math.hypot(a[0] - b[0], a[1] - b[1]) * (c.enc || 1) / ossos(c.p2, c.vis)[8].l2, mao: true };
    return r;
  }
  // Só vale medir quem está com o tronco livre. Devolve o que atrapalha; lista vazia = medida confiável.
  function problemas(c) {
    const r = [], P = c.p2, L = linhas(c), o = ossos(P, c.vis)[8], T = o.l2, u = [-o.v[0] / T, -o.v[1] / T], mx = media(P, [11, 12], 'x'), my = media(P, [11, 12], 'y');
    if (Object.keys(L).length < 3) return ['linhas']; if (Object.keys(c.man || {}).length) return []; // a pessoa conferiu
    // braço ou mão na frente do tronco, entre o peito e o quadril
    const frente = [[13, 15], [14, 16], [11, 13], [12, 14]].some(([a, b], n) => c.vis[a] > 0.3 && c.vis[b] > 0.3 && [0, 0.25, 0.5, 0.75, 1].some(t => {
      if (n > 1 && t < 0.5) return false; const x = P[a].x + (P[b].x - P[a].x) * t - mx, y = P[a].y + (P[b].y - P[a].y) * t - my, h = (x * u[0] + y * u[1]) / T, l = Math.abs(-x * u[1] + y * u[0]) / T; return h > 0.2 && h < 1.1 && l < 0.2; }));
    // manga ou braço encostado: a ponta da linha cai em cima do braço
    const colado = tracos(c).some(t => [t.a, t.b].some(q => [[11, 13], [13, 15], [12, 14], [14, 16]].some(([a, b]) => c.vis[a] > 0.3 && c.vis[b] > 0.3 && noSegmento(q[0], q[1], P[a], P[b]) < 0.2 * T)));
    if (frente || colado) r.push('braço');
    if (Object.values(L).some(x => !c.dois?.[x.i])) r.push('borda');
    // sentado, agachado ou perna aberta: a coxa sai da direção do tronco
    const t3 = ossos(c.p3, c.vis)[8].v, tn = Math.hypot(...t3); if ([[23, 25], [24, 26]].some(([q, j]) => { if (c.vis[j] < 0.5) return false; const v = ['x', 'y', 'z'].map(k => c.p3[j][k] - c.p3[q][k]); return -v.reduce((s, x, i) => s + x * t3[i], 0) / (tn * Math.hypot(...v)) < 0.77; })) r.push('perna');
    if (Math.abs(Math.sin(lado(c) * Math.PI / 180)) > 0.57) r.push('lado');
    const l = c.larg.slice(1, 11).filter(x => x); if (l.some((x, i) => i && Math.abs(Math.log(x / l[i - 1])) > 0.3)) r.push('degrau');
    return r;
  }
  // Onde desenhar cada linha, nas coordenadas da foto
  function tracos(c) {
    const o = ossos(c.p2, c.vis)[8], T = o.l2, ux = -o.v[0] / T, uy = -o.v[1] / T, x0 = media(c.p2, [11, 12], 'x'), y0 = media(c.p2, [11, 12], 'y');
    const L = linhas(c), chute = { peito: [2, 0.62], cintura: [5, 0.52], quadris: [9, 0.68] }; // sem medida: posição provável, só para a pessoa arrastar
    return Object.keys(chute).map(nome => { if (c.man?.[nome]) return { nome, a: c.man[nome][0], b: c.man[nome][1] }; const solta = !L[nome], { v, i } = L[nome] || { i: chute[nome][0], v: chute[nome][1] }; const t = ALTURAS[i] * T, m = (c.lin?.[i] || 0) * T, z = v * T / (c.enc || 1) / 2, x = x0 + ux * t, y = y0 + uy * t; return { nome, solta, a: [x - uy * (m - z), y + ux * (m - z)], b: [x - uy * (m + z), y + ux * (m + z)] }; });
  }
  // Proporção: só a relação entre as partes. Tamanho, distância da câmera e corpo maior ou menor por igual não contam.
  const RELACOES = [['peito/quadril', 'peito', 'quadris', 2], ['peito/cintura', 'peito', 'cintura', 1], ['cintura/quadril', 'cintura', 'quadris', 1]];
  function comparar(a, b) {
    const dif = ((lado(a) - lado(b)) % 180 + 270) % 180 - 90; if (!(Math.abs(dif) <= 30)) return null; // largura só se compara na mesma vista
    const A = linhas(a), B = linhas(b), partes = []; let s = 0, p = 0;
    for (const [n, x, y, w] of RELACOES) { const ok = A[x] && A[y] && B[x] && B[y], d = ok ? Math.log(B[x].v / B[y].v) - Math.log(A[x].v / A[y].v) : null; if (ok) partes.push([n, Math.exp(d) - 1]); s += w * (ok ? Math.min(0.4, Math.abs(d)) : 0.12) ** 2; p += w; }
    if (partes[0]?.[0] !== 'peito/quadril') return null;
    const corpo = Math.sqrt(s / p), pq = Math.abs(Math.log(1 + partes[0][1])), completo = partes.length === 3, passa = t => completo && corpo <= t && pq <= t;
    return { corpo, partes, inst: b.inst ?? null, nota: Math.exp(-((corpo / 0.2) ** 2)), nivel: passa(AJUSTE.bom) ? 2 : passa(AJUSTE.ok) ? 1 : 0 };
  }
  // Junta duas medidas da mesma pessoa (normal e espelhada). 'inst' = quanto elas discordam entre si.
  function unir(a, b) {
    if (!a.larg || !b.larg) return a.larg ? { ...a, inst: 0.06 } : { ...a, larg: b.larg, lin: b.lin, enc: b.enc, dois: b.dois, inst: 0.06 };
    let s = 0, n = 0; const larg = a.larg.map((x, i) => { const y = b.larg[i]; if (x && y) { if (i < 11) { s += Math.log(x / y) ** 2; n++; } return Math.sqrt(x * y); } return x || y || null; });
    return { ...a, larg, lin: a.lin.map((x, i) => x == null ? b.lin[i] : b.lin[i] == null ? x : (x + b.lin[i]) / 2), inst: n ? Math.sqrt(s / n) : 0.06 };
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
    const mede = (cx, cy, nx, ny, max, outros) => { if (!em(cx, cy)) { lin.push(null); dois.push(false); return null; } const e = anda(cx, cy, -nx, -ny, max, outros), f = anda(cx, cy, nx, ny, max, outros); lin.push(e == null || f == null ? 0 : (f - e) / 2 / T); dois.push(e != null && f != null); return e == null && f == null ? null : (e == null ? 2 * f : f == null ? 2 * e : e + f) / R; };
    const dois = []; // a borda apareceu dos dois lados, sem braço encostado
    const lin = []; // quanto o meio do corpo sai do eixo em cada altura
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
    return { larg: l, lin, enc, dois };
  }
  function montar(lm, wl, masc, mw, mh, w, h) {
    const p2 = lm.map(p => ({ x: p.x * w, y: p.y * h, z: 0 })), p3 = wl.map(p => ({ x: p.x, y: p.y, z: p.z }));
    const vis = lm.map(p => p.x < -0.02 || p.y < -0.02 || p.x > 1.02 || p.y > 1.02 ? 0 : p.visibility ?? 1);
    const vs = p2.filter((_, i) => vis[i] > 0.5), xs = vs.map(p => p.x), ys = vs.map(p => p.y);
    return { p2, p3, vis, larg: null, ...(masc ? larguras(p2, p3, vis, masc, mw, mh, w, h) : null), caixa: vs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 0, 0] };
  }
  return { AJUSTE, comparar, problemas, linhas, tracos, unir, montar, espelhar };
}
if (typeof module !== 'undefined') module.exports = criarCorpo;
