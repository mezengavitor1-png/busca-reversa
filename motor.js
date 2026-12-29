// Motor de busca reversa por geometria. Sem dependências.
// Tudo mora dentro de uma função para rodar igual na página, num Web Worker e no Node.
// Convenção: a coordenada inteira é o CENTRO do pixel. H leva pixel da busca -> pixel do acervo.
function criarMotor() {
  // Limiares num lugar só: é aqui que as avaliações do usuário entram.
  const AJUSTE = {
    pontos: 900,        // máximo de pontos por imagem
    contraste: 0.012,   // DoG mínimo (imagem 0..1)
    borda: 10,          // razão de curvatura (elimina pontos sobre arestas)
    razao: 0.85,        // teste de razão de Lowe
    raio: 3,            // px, inlier final
    minInliers: 8,
    minNFA: 8,          // -log10 do número esperado de alarmes falsos
    curta: 48,          // candidatos verificados por worker
    nccMesma: 0.8       // correlação dos pixels a partir da qual é a MESMA imagem
  };

  // ---------- imagem ----------
  function borrar(src, w, h, s) {
    const r = Math.max(1, Math.ceil(s * 3.5)), k = new Float32Array(r + 1);
    let soma = 0;
    for (let i = 0; i <= r; i++) { k[i] = Math.exp(-(i * i) / (2 * s * s)); soma += i ? 2 * k[i] : k[i]; }
    for (let i = 0; i <= r; i++) k[i] /= soma;
    const t = new Float32Array(w * h), o = new Float32Array(w * h), lin = new Float32Array(Math.max(w, h) + 2 * r);
    for (let y = 0; y < h; y++) {
      const b = y * w;
      for (let x = -r; x < w + r; x++) lin[x + r] = src[b + (x < 0 ? 0 : x >= w ? w - 1 : x)];
      for (let x = 0; x < w; x++) {
        let v = lin[x + r] * k[0];
        for (let i = 1; i <= r; i++) v += k[i] * (lin[x + r - i] + lin[x + r + i]);
        t[b + x] = v;
      }
    }
    for (let y = 0; y < h; y++) {
      const b = y * w;
      for (let x = 0; x < w; x++) o[b + x] = t[b + x] * k[0];
      for (let i = 1; i <= r; i++) {
        const c = Math.max(0, y - i) * w, d = Math.min(h - 1, y + i) * w, ki = k[i];
        for (let x = 0; x < w; x++) o[b + x] += ki * (t[c + x] + t[d + x]);
      }
    }
    return o;
  }
  function metade(s, w, h) {
    const W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = s[2 * y * w + 2 * x];
    return [o, W, H];
  }
  function espelhar(g, w, h) {
    const o = new g.constructor(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = g[y * w + w - 1 - x];
    return o;
  }

  // ---------- pontos (DoG com refinamento subpixel) e descritores (RootSIFT) ----------
  function extrair(cinza, w, h, max = AJUSTE.pontos) {
    const S = 3, S0 = 1.6;
    let base = new Float32Array(w * h);
    for (let i = 0; i < base.length; i++) base[i] = cinza[i] / 255;
    base = borrar(base, w, h, Math.sqrt(S0 * S0 - 0.25));
    const pts = [], piramide = [];
    let W = w, H = h;
    for (let o = 0; Math.min(W, H) >= 20 && o < 6; o++) {
      const G = [base];
      for (let i = 1; i < S + 3; i++) {
        const a = S0 * 2 ** ((i - 1) / S), b = S0 * 2 ** (i / S);
        G.push(borrar(G[i - 1], W, H, Math.sqrt(b * b - a * a)));
      }
      const D = [];
      for (let i = 0; i < S + 2; i++) {
        const d = new Float32Array(W * H), a = G[i], b = G[i + 1];
        for (let j = 0; j < d.length; j++) d[j] = b[j] - a[j];
        D.push(d);
      }
      piramide.push({ G, W, H });
      for (let l = 1; l <= S; l++) extremos(D, l, W, H, o, pts);
      [base, W, H] = metade(G[S], W, H);
    }
    // Espalha os pontos pela imagem: geometria precisa exige cobertura, não amontoado.
    pts.sort((a, b) => b.r - a.r);
    const lado = Math.sqrt(w * h / 64), cota = Math.ceil(max / 28), cont = {}, sel = [], resto = [];
    for (const p of pts) {
      const c = (p.x / lado | 0) + ',' + (p.y / lado | 0);
      cont[c] = (cont[c] || 0) + 1;
      (cont[c] <= cota ? sel : resto).push(p);
    }
    const lista = [];
    for (const p of sel.concat(resto)) {
      if (lista.length >= max) break;
      for (const a of orientar(piramide[p.o], p)) if (lista.length < max) lista.push({ ...p, a });
    }
    const n = lista.length, xy = new Float32Array(n * 2), esc = new Float32Array(n), ang = new Float32Array(n);
    const desc = new Uint8Array(n * 128), sig = new Uint32Array(n * 4);
    lista.forEach((p, i) => {
      xy[2 * i] = p.x; xy[2 * i + 1] = p.y; esc[i] = p.s; ang[i] = p.a;
      descrever(piramide[p.o], p, desc.subarray(i * 128, i * 128 + 128));
      // assinatura de 128 bits: compara cada orientação com a vizinha
      for (let j = 0; j < 128; j++) {
        const v = desc[i * 128 + j], u = desc[i * 128 + (j & ~7) + ((j + 1) & 7)];
        if (v > u) sig[i * 4 + (j >> 5)] |= 1 << (j & 31);
      }
    });
    return { n, w, h, xy, esc, ang, desc, sig };
  }
  function extremos(D, l, W, H, o, pts) {
    const S = 3, B = 5, a = D[l - 1], b = D[l], c = D[l + 1], min0 = AJUSTE.contraste * 0.5;
    for (let y = B; y < H - B; y++) for (let x = B; x < W - B; x++) {
      const i = y * W + x, v = b[i];
      if (v < min0 && v > -min0) continue;
      const s = v > 0 ? 1 : -1, m = v * s;
      let ok = b[i - 1] * s < m && b[i + 1] * s <= m;
      for (let q = -1; ok && q < 2; q++) for (let j = i + q * W - 1; j < i + q * W + 2; j++)
        if (a[j] * s > m || c[j] * s > m || (j !== i && b[j] * s > m)) { ok = false; break; }
      if (!ok) continue;
      let X = x, Y = y, L = l, u, dx, dy, ds, val, bom = false, dxx, dyy, dxy;
      for (let it = 0; it < 5; it++) {
        const p = D[L - 1], q = D[L], r = D[L + 1], k = Y * W + X;
        dx = (q[k + 1] - q[k - 1]) / 2; dy = (q[k + W] - q[k - W]) / 2; ds = (r[k] - p[k]) / 2;
        dxx = q[k + 1] + q[k - 1] - 2 * q[k]; dyy = q[k + W] + q[k - W] - 2 * q[k];
        const dss = r[k] + p[k] - 2 * q[k];
        dxy = (q[k + W + 1] - q[k + W - 1] - q[k - W + 1] + q[k - W - 1]) / 4;
        const dxs = (r[k + 1] - r[k - 1] - p[k + 1] + p[k - 1]) / 4, dys = (r[k + W] - r[k - W] - p[k + W] + p[k - W]) / 4;
        u = resolver([dxx, dxy, dxs, -dx, dxy, dyy, dys, -dy, dxs, dys, dss, -ds], 3);
        if (!u) break;
        if (Math.abs(u[0]) < 0.6 && Math.abs(u[1]) < 0.6 && Math.abs(u[2]) < 0.6) {
          val = q[k] + (dx * u[0] + dy * u[1] + ds * u[2]) / 2; bom = true; break;
        }
        if (!(Math.abs(u[0]) < 5 && Math.abs(u[1]) < 5 && Math.abs(u[2]) < 5)) break;
        X += Math.round(u[0]); Y += Math.round(u[1]); L += Math.round(u[2]);
        if (L < 1 || L > S || X < B || Y < B || X >= W - B || Y >= H - B) break;
      }
      if (!bom || Math.abs(val) < AJUSTE.contraste) continue;
      const tr = dxx + dyy, det = dxx * dyy - dxy * dxy, e = AJUSTE.borda;
      if (det <= 0 || tr * tr * e >= (e + 1) * (e + 1) * det) continue;
      const so = 1.6 * 2 ** ((L + u[2]) / S), z = 2 ** o;
      pts.push({ x: (X + u[0]) * z, y: (Y + u[1]) * z, s: so * z, so, xo: X + u[0], yo: Y + u[1], o, L, r: Math.abs(val) });
    }
  }
  function orientar(P, p) {
    const g = P.G[p.L], W = P.W, H = P.H, sg = 1.5 * p.so, r = Math.round(3 * sg), h = new Float64Array(36);
    const cx = Math.round(p.xo), cy = Math.round(p.yo);
    for (let y = Math.max(1, cy - r); y <= Math.min(H - 2, cy + r); y++)
      for (let x = Math.max(1, cx - r); x <= Math.min(W - 2, cx + r); x++) {
        const i = y * W + x, gx = g[i + 1] - g[i - 1], gy = g[i + W] - g[i - W];
        const d2 = (x - p.xo) ** 2 + (y - p.yo) ** 2;
        h[(Math.round(Math.atan2(gy, gx) * 18 / Math.PI) + 36) % 36] += Math.hypot(gx, gy) * Math.exp(-d2 / (2 * sg * sg));
      }
    const t = h.map((v, i) => (6 * v + 4 * (h[(i + 35) % 36] + h[(i + 1) % 36]) + h[(i + 34) % 36] + h[(i + 2) % 36]) / 16);
    const m = Math.max(...t), out = [];
    for (let i = 0; i < 36; i++) {
      const a = t[(i + 35) % 36], b = t[i], c = t[(i + 1) % 36];
      if (b > a && b > c && b >= 0.8 * m) out.push((i + 0.5 * (a - c) / (a - 2 * b + c)) * Math.PI / 18);
    }
    return out.slice(0, 2);
  }
  function descrever(P, p, out) {
    const g = P.G[p.L], W = P.W, H = P.H, c = Math.cos(p.a), s = Math.sin(p.a), larg = 3 * p.so;
    const r = Math.min(Math.round(larg * Math.SQRT2 * 2.5), W + H), h = new Float32Array(6 * 6 * 8);
    const cx = Math.round(p.xo), cy = Math.round(p.yo);
    for (let y = Math.max(1, cy - r); y <= Math.min(H - 2, cy + r); y++)
      for (let x = Math.max(1, cx - r); x <= Math.min(W - 2, cx + r); x++) {
        const dx = x - p.xo, dy = y - p.yo, u = (c * dx + s * dy) / larg, v = (-s * dx + c * dy) / larg;
        const cu = u + 2.5, cv = v + 2.5;
        if (cu <= 0 || cv <= 0 || cu >= 5 || cv >= 5) continue;
        const i = y * W + x, gx = g[i + 1] - g[i - 1], gy = g[i + W] - g[i - W];
        const m = Math.hypot(gx, gy) * Math.exp(-(u * u + v * v) / 8);
        let a = (Math.atan2(gy, gx) - p.a) * 4 / Math.PI; a = ((a % 8) + 8) % 8;
        const iu = cu | 0, iv = cv | 0, ia = a | 0, fu = cu - iu, fv = cv - iv, fa = a - ia, ib = (ia + 1) & 7;
        for (let q = 0; q < 2; q++) for (let t = 0; t < 2; t++) {
          const k = ((iv + q) * 6 + iu + t) * 8, z = m * (q ? fv : 1 - fv) * (t ? fu : 1 - fu);
          h[k + (ia & 7)] += z * (1 - fa); h[k + ib] += z * fa;
        }
      }
    const d = new Float32Array(128);
    let n = 0, l1 = 0;
    for (let i = 0; i < 128; i++) { d[i] = h[(((i >> 5) + 1) * 6 + ((i >> 3) & 3) + 1) * 8 + (i & 7)]; n += d[i] * d[i]; }
    n = Math.sqrt(n) || 1;
    for (let i = 0; i < 128; i++) { d[i] = Math.min(d[i] / n, 0.2); l1 += d[i]; }
    for (let i = 0; i < 128; i++) out[i] = Math.min(255, Math.round(Math.sqrt(d[i] / (l1 || 1)) * 512));
  }

  // ---------- correspondências ----------
  function bits(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }
  // Triagem rápida: quantos pontos fortes da busca têm par nítido neste quadro.
  function triagem(q, f) {
    const a = q.sig, b = f.sig, nq = Math.min(q.n, 300);
    let votos = 0;
    for (let i = 0; i < nq; i++) {
      const A = a[4 * i], B = a[4 * i + 1], C = a[4 * i + 2], D = a[4 * i + 3];
      let m = 129, m2 = 129;
      for (let j = 0, e = f.n * 4; j < e; j += 4) {
        const d = bits(A ^ b[j]) + bits(B ^ b[j + 1]) + bits(C ^ b[j + 2]) + bits(D ^ b[j + 3]);
        if (d < m) { m2 = m; m = d; } else if (d < m2) m2 = d;
      }
      if (m < 40 && m < 0.85 * m2) votos += 1 + (40 - m) / 20;
    }
    return votos;
  }
  function casar(q, f) {
    const nq = q.n, nf = f.n, A = q.desc, B = f.desc, P = q.sig, R = f.sig;
    const mj = new Int32Array(nq).fill(-1), s1 = new Int32Array(nq), s2 = new Int32Array(nq);
    const mi = new Int32Array(nf).fill(-1), t1 = new Int32Array(nf);
    for (let i = 0; i < nq; i++) {
      const a = i * 128, p0 = P[4 * i], p1 = P[4 * i + 1], p2 = P[4 * i + 2], p3 = P[4 * i + 3];
      for (let j = 0; j < nf; j++) {
        const b = j * 128, r = 4 * j;
        // par aleatório difere em ~64 bits: descarta barato antes da conta completa
        if (bits(p0 ^ R[r]) + bits(p1 ^ R[r + 1]) + bits(p2 ^ R[r + 2]) + bits(p3 ^ R[r + 3]) > 52) continue;
        let s = 0;
        for (let k = 0; k < 128; k += 4) s += A[a + k] * B[b + k] + A[a + k + 1] * B[b + k + 1] + A[a + k + 2] * B[b + k + 2] + A[a + k + 3] * B[b + k + 3];
        if (s > s1[i]) { s2[i] = s1[i]; s1[i] = s; mj[i] = j; } else if (s > s2[i]) s2[i] = s;
        if (s > t1[j]) { t1[j] = s; mi[j] = i; }
      }
    }
    const out = [], M = 512 * 512;
    for (let i = 0; i < nq; i++) {
      const j = mj[i];
      if (j < 0 || mi[j] !== i) continue;
      const d = Math.sqrt(Math.max(0, 2 * (M - s1[i]))), e = Math.sqrt(Math.max(1, 2 * (M - s2[i])));
      if (d < AJUSTE.razao * e) out.push({ i, j, d: d / e, x: q.xy[2 * i], y: q.xy[2 * i + 1], u: f.xy[2 * j], v: f.xy[2 * j + 1], ds: f.esc[j] / q.esc[i], da: f.ang[j] - q.ang[i], sx: f.esc[j] });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  // ---------- álgebra ----------
  function resolver(m, n) { // eliminação de Gauss, matriz aumentada n x (n+1)
    const c = n + 1;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(m[r * c + i]) > Math.abs(m[p * c + i])) p = r;
      if (Math.abs(m[p * c + i]) < 1e-14) return null;
      if (p !== i) for (let k = i; k < c; k++) { const t = m[i * c + k]; m[i * c + k] = m[p * c + k]; m[p * c + k] = t; }
      for (let r = 0; r < n; r++) if (r !== i) {
        const z = m[r * c + i] / m[i * c + i];
        if (z) for (let k = i; k < c; k++) m[r * c + k] -= z * m[i * c + k];
      }
    }
    const o = new Float64Array(n);
    for (let i = 0; i < n; i++) o[i] = m[i * c + n] / m[i * c + i];
    return o;
  }
  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    if (!(Math.abs(D) > 1e-12)) return null;
    return [A / D, (c * h - b * i) / D, (b * f - c * e) / D, B / D, (a * i - c * g) / D, (c * d - a * f) / D, C / D, (b * g - a * h) / D, (a * e - b * d) / D];
  }
  function mul(a, b) {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    return o;
  }
  function norma(H) { return H && Math.abs(H[8]) > 1e-12 ? H.map(v => v / H[8]) : null; }
  function proj(H, x, y) { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z, z]; }

  // Mínimos quadrados. np = 6 (afim) ou 8 (homografia). Gauss-Newton no erro de reprojeção.
  function ajustar(c, np, H0, peso) {
    const n = c.length; if (n < np / 2) return null;
    let mx = 0, my = 0, mu = 0, mv = 0;
    for (const p of c) { mx += p.x; my += p.y; mu += p.u; mv += p.v; }
    mx /= n; my /= n; mu /= n; mv /= n;
    let e1 = 0, e2 = 0;
    for (const p of c) { e1 += Math.hypot(p.x - mx, p.y - my); e2 += Math.hypot(p.u - mu, p.v - mv); }
    e1 = n / (e1 || 1); e2 = n / (e2 || 1);
    const T1 = [e1, 0, -e1 * mx, 0, e1, -e1 * my, 0, 0, 1], T2i = [1 / e2, 0, mu, 0, 1 / e2, mv, 0, 0, 1], T2 = [e2, 0, -e2 * mu, 0, e2, -e2 * mv, 0, 0, 1];
    let h = null, JTJ;
    if (H0) { const t = norma(mul(mul(T2, H0), inv3(T1))); if (t) h = t.slice(0, 8); }
    for (let it = 0; it < (h ? 6 : 7); it++) {
      const c1 = np + 1, A = new Float64Array(np * c1), J = new Float64Array(np), linear = !h;
      for (const p of c) {
        const x = (p.x - mx) * e1, y = (p.y - my) * e1, u = (p.u - mu) * e2, v = (p.v - mv) * e2;
        let z = 1, U = 0, V = 0;
        if (!linear) { z = h[6] * x + h[7] * y + 1; U = (h[0] * x + h[1] * y + h[2]) / z; V = (h[3] * x + h[4] * y + h[5]) / z; }
        let w = peso ? 1 / (p.sx * p.sx) : 1; // ponto grande localiza pior
        if (!linear) { const r = Math.hypot(u - U, v - V) / e2; w /= 1 + (r / 1.5) ** 2; }
        for (let q = 0; q < 2; q++) {
          const alvo = q ? v : u, est = q ? V : U;
          J.fill(0);
          J[q * 3] = x / z; J[q * 3 + 1] = y / z; J[q * 3 + 2] = 1 / z;
          if (np === 8) { const t = linear ? alvo : est; J[6] = -x * t / z; J[7] = -y * t / z; }
          const r = linear ? alvo : alvo - est;
          for (let a = 0; a < np; a++) { for (let b = a; b < np; b++) A[a * c1 + b] += w * J[a] * J[b]; A[a * c1 + np] += w * J[a] * r; }
        }
      }
      for (let a = 0; a < np; a++) for (let b = 0; b < a; b++) A[a * c1 + b] = A[b * c1 + a];
      JTJ = A.slice();
      const d = resolver(A, np);
      if (!d || d.some(v => !isFinite(v))) return null;
      if (linear) { h = [...d]; if (np === 6) h.push(0, 0); if (np === 6 && !peso) break; }
      else { let m = 0; for (let a = 0; a < np; a++) { h[a] += d[a]; m = Math.max(m, Math.abs(d[a])); } if (m < 1e-9) break; }
    }
    const H = norma(mul(mul(T2i, [...h, 1]), T1));
    if (!H) return null;
    H.aux = { JTJ, h, e1, e2, mx, my, np };
    return H;
  }
  function dentro(H, c, raio) {
    const I = inv3(H); if (!I) return { in: [], custo: Infinity };
    const r2 = raio * raio, out = []; let custo = 0;
    for (const p of c) {
      const a = proj(H, p.x, p.y), b = proj(I, p.u, p.v);
      const e = Math.max((a[0] - p.u) ** 2 + (a[1] - p.v) ** 2, (b[0] - p.x) ** 2 + (b[1] - p.y) ** 2);
      if (a[2] > 0 && e < r2) { out.push(p); custo += e / r2; } else custo++;
    }
    return { in: out, custo };
  }
  // Uma homografia só vale se for fisicamente possível: sem dobra, sem espelho, sem colapso.
  function plausivel(H, w, h) {
    const c = [[0, 0], [w, 0], [w, h], [0, h]].map(p => proj(H, p[0], p[1]));
    if (c.some(p => !(p[2] > 0.05) || !isFinite(p[0] + p[1]))) return false;
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) & 3], d = c[(i + 2) & 3];
      if ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) <= 0) return false;
      area += a[0] * b[1] - b[0] * a[1];
    }
    const z = Math.sqrt(area / 2 / (w * h));
    if (z < 0.06 || z > 16) return false;
    const l = i => Math.hypot(c[i][0] - c[(i + 1) & 3][0], c[i][1] - c[(i + 1) & 3][1]);
    const r = (l(0) + l(2)) / (l(1) + l(3)) * h / w;
    return r > 0.2 && r < 5 && Math.max(l(0) / l(2), l(2) / l(0), l(1) / l(3), l(3) / l(1)) < 6;
  }
  const LF = [0]; function lf(n) { while (LF.length <= n) LF.push(LF[LF.length - 1] + Math.log10(LF.length)); return LF[n]; }
  const comb = (n, k) => lf(n) - lf(k) - lf(n - k);
  // Critério a contrario: quantas coincidências tão boas assim o acaso produziria? (-log10)
  function nfa(n, k, raio, w, h, dof = 4) {
    if (k <= dof) return -99;
    const p = Math.min(1, Math.max(0.002, 4 * Math.PI * raio * raio / (w * h)));
    return -(Math.log10(n) + comb(n, k) + comb(k, dof) + (k - dof) * Math.log10(p));
  }
  function sorteador(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function geometria(q, f) {
    const c = casar(q, f), n = c.length;
    if (n < AJUSTE.minInliers) return null;
    const cand = [];
    const testar = (H, r) => { if (H) { const d = dentro(H, c, r); if (d.in.length >= 4) cand.push([d.custo, H]); } };
    // 1) Determinístico: cada par sozinho já dá posição, escala e rotação (semelhança).
    for (const p of c.slice(0, 250)) {
      const a = p.ds * Math.cos(p.da), b = p.ds * Math.sin(p.da);
      testar([a, -b, p.u - a * p.x + b * p.y, b, a, p.v - b * p.x - a * p.y, 0, 0, 1], 12);
    }
    cand.sort((a, b) => a[0] - b[0]); cand.length = Math.min(cand.length, 12);
    const loose = cand.splice(0).map(k => k[1]);
    for (let H of loose) for (const r of [12, 9, 6]) {
      const d = dentro(H, c, r).in; if (d.length < 4) break;
      const N = ajustar(d, d.length > 7 && r < 12 ? 8 : 6); if (!N) break;
      H = N; testar(H, 4);
    }
    // 2) RANSAC de 4 pontos com sorteio progressivo, para perspectiva forte. Semente fixa: mesmo resultado sempre.
    const rnd = sorteador(7), T = Math.min(1500, n * 40);
    for (let t = 0; t < T; t++) {
      const m = Math.min(n, 8 + Math.floor(n * t / T)), s = new Set();
      while (s.size < 4) s.add(rnd() * m | 0);
      const H = ajustar4([...s].map(i => c[i]));
      if (H && plausivel(H, q.w, q.h)) testar(H, 4);
    }
    cand.sort((a, b) => a[0] - b[0]);
    let melhor = null;
    for (const [, H0] of cand.slice(0, 8)) {
      let H = H0, d;
      for (const r of [5, 4, 3, 3]) {
        d = dentro(H, c, r).in; if (d.length < 5) break;
        const N = ajustar(d, d.length < 7 ? 6 : 8, null, true); if (!N) break; H = N;
      }
      if (!plausivel(H, q.w, q.h)) continue;
      const g = dentro(H, c, AJUSTE.raio);
      if (!melhor || g.custo < melhor.custo) melhor = { H, custo: g.custo, in: g.in };
    }
    if (!melhor || melhor.in.length < 6) return null;
    const k0 = unicos(melhor.in), N0 = nfa(n, k0, AJUSTE.raio, f.w, f.h);
    if (N0 < 2) return null;
    // 3) Recasamento guiado: com a geometria em mãos, resgata pontos que o teste de razão jogou fora.
    let H = melhor.H, g = melhor.in;
    for (let it = 0; it < 2; it++) {
      const m = guiado(q, f, H); if (m.length < g.length * 0.8) break;
      const N = ajustar(m, 8, H, true);
      if (!N || !plausivel(N, q.w, q.h)) break;
      const d = dentro(N, m, AJUSTE.raio).in; if (d.length < 6) break;
      H = N; g = d;
    }
    const ks = unicos(g);
    let s2 = 0, sp = 0; for (const p of g) { const a = proj(H, p.x, p.y), e = (a[0] - p.u) ** 2 + (a[1] - p.v) ** 2; s2 += e; sp += e / (p.sx * p.sx); }
    // Cobertura: fração da busca ocupada pela caixa dos pontos confirmados
    const xs = g.map(p => p.x).sort((a, b) => a - b), ys = g.map(p => p.y).sort((a, b) => a - b), e = v => v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)];
    const cob = Math.sqrt(Math.max(0, e(xs) * e(ys)) / (q.w * q.h));
    return { H, pares: n, inliers: ks, nfa: N0, rms: Math.sqrt(s2 / g.length), cobertura: cob, incerteza: incerteza(H, q.w, q.h, sp / Math.max(1, 2 * g.length - 8)), pontos: g.map(p => [p.x, p.y, p.u, p.v]) };
  }
  function ajustar4(c) {
    for (let i = 0; i < 4; i++) { // rejeita trios quase colineares e troca de orientação
      const a = c[i], b = c[(i + 1) & 3], d = c[(i + 2) & 3];
      const s = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x), t = (b.u - a.u) * (d.v - a.v) - (b.v - a.v) * (d.u - a.u);
      if (Math.abs(s) < 60 || Math.abs(t) < 60 || s * t < 0) return null;
    }
    const M = new Float64Array(72);
    c.forEach((p, i) => {
      const x = p.x / 300 - 1, y = p.y / 300 - 1, u = p.u / 300 - 1, v = p.v / 300 - 1, a = i * 18;
      M[a] = x; M[a + 1] = y; M[a + 2] = 1; M[a + 6] = -x * u; M[a + 7] = -y * u; M[a + 8] = u;
      M[a + 12] = x; M[a + 13] = y; M[a + 14] = 1; M[a + 15] = -x * v; M[a + 16] = -y * v; M[a + 17] = v;
    });
    const h = resolver(M, 8); if (!h) return null;
    return norma(mul(mul([300, 0, 300, 0, 300, 300, 0, 0, 1], [...h, 1]), [1 / 300, 0, -1, 0, 1 / 300, -1, 0, 0, 1]));
  }
  // Pontos repetidos no mesmo lugar contam uma vez só
  function unicos(g) { const s = new Set(), t = new Set(); for (const p of g) { s.add((p.x >> 2) + ',' + (p.y >> 2)); t.add((p.u >> 2) + ',' + (p.v >> 2)); } return Math.min(s.size, t.size); }
  function guiado(q, f, H) {
    const cel = 8, W = Math.ceil(f.w / cel) + 1, grade = new Map(), R = AJUSTE.raio + 1, out = [], usado = new Map();
    for (let j = 0; j < f.n; j++) { const k = (f.xy[2 * j + 1] / cel | 0) * W + (f.xy[2 * j] / cel | 0); (grade.get(k) || grade.set(k, []).get(k)).push(j); }
    for (let i = 0; i < q.n; i++) {
      const x = q.xy[2 * i], y = q.xy[2 * i + 1], [u, v, z] = proj(H, x, y);
      if (z <= 0 || u < 0 || v < 0 || u >= f.w || v >= f.h) continue;
      let b = 0, bj = -1;
      for (let gy = Math.max(0, (v - R) / cel | 0); gy <= (v + R) / cel; gy++) for (let gx = Math.max(0, (u - R) / cel | 0); gx <= (u + R) / cel; gx++)
        for (const j of grade.get(gy * W + gx) || []) {
          if ((f.xy[2 * j] - u) ** 2 + (f.xy[2 * j + 1] - v) ** 2 > R * R) continue;
          let s = 0; for (let k = 0; k < 128; k++) s += q.desc[i * 128 + k] * f.desc[j * 128 + k];
          if (s > b) { b = s; bj = j; }
        }
      if (bj >= 0 && b > 0.78 * 512 * 512 && !(usado.get(bj)?.b >= b)) usado.set(bj, { b, p: { i, j: bj, x, y, u: f.xy[2 * bj], v: f.xy[2 * bj + 1], sx: f.esc[bj] } });
    }
    for (const o of usado.values()) out.push(o.p);
    return out;
  }
  // Propaga a covariância do ajuste até os 4 cantos: quanto o contorno pode estar errado (1 sigma, px)
  function incerteza(H, w, h, var0) {
    const A = H.aux; if (!A || A.np !== 8) return null;
    const n = 8, cov = [];
    for (let k = 0; k < n; k++) {
      const m = new Float64Array(72);
      for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) m[i * 9 + j] = A.JTJ[i * 9 + j]; m[i * 9 + 8] = i === k ? 1 : 0; }
      const s = resolver(m, n); if (!s) return null; cov.push(s);
    }
    let pior = 0;
    for (const [X, Y] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      const x = (X - A.mx) * A.e1, y = (Y - A.my) * A.e1, q = A.h, z = q[6] * x + q[7] * y + 1;
      const U = (q[0] * x + q[1] * y + q[2]) / z, V = (q[3] * x + q[4] * y + q[5]) / z; let t = 0;
      for (const J of [[x, y, 1, 0, 0, 0, -x * U, -y * U], [0, 0, 0, x, y, 1, -x * V, -y * V]])
        for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) t += J[a] * J[b] * cov[a][b] / (z * z);
      pior = Math.max(pior, t);
    }
    return Math.sqrt(Math.max(0, pior * var0));
  }

  // ---------- refinamento fotométrico: alinha os PIXELS, não só os pontos ----------
  function refinar(Q, qw, qh, F, fw, fh, H0) {
    let H = H0.slice(0, 9), ncc0 = null, ncc = null;
    const c = Math.max(qw, qh) / 2, T = [1 / c, 0, -qw / 2 / c, 0, 1 / c, -qh / 2 / c, 0, 0, 1], Ti = [c, 0, qw / 2, 0, c, qh / 2, 0, 0, 1];
    const ori = correlacao(Q, qw, qh, F, fw, fh, H); ncc0 = ori;
    const cr = [[0, 0], [qw, 0], [qw, qh], [0, qh]], c0 = cr.map(p => proj(H, p[0], p[1]));
    // iguala a resolução: borra o lado com mais detalhe
    const z = Math.sqrt(Math.abs((c0[2][0] - c0[0][0]) * (c0[3][1] - c0[1][1]) - (c0[2][1] - c0[0][1]) * (c0[3][0] - c0[1][0])) / 2 / (qw * qh));
    for (const sig of [2, 1]) {
      const a = borrar(Q, qw, qh, sig * Math.max(1, 1 / z)), b = borrar(F, fw, fh, sig * Math.max(1, z));
      const passo = Math.max(1, Math.sqrt(qw * qh / 30000));
      let G = norma(mul(H, Ti)); // coordenadas normalizadas -> acervo
      for (let it = 0; it < 12; it++) {
        const A = [], n0 = [];
        let sa = 0, sb = 0, saa = 0, sbb = 0, n = 0;
        for (let y = 2; y < qh - 2; y += passo) for (let x = 2; x < qw - 2; x += passo) {
          const X = Math.round(x), Y = Math.round(y), p = (X - qw / 2) / c, q = (Y - qh / 2) / c;
          const w = G[6] * p + G[7] * q + 1, u = (G[0] * p + G[1] * q + G[2]) / w, v = (G[3] * p + G[4] * q + G[5]) / w;
          if (!(u > 1 && v > 1 && u < fw - 3 && v < fh - 3)) continue;
          const i = v | 0, j = u | 0, fy = v - i, fx = u - j, k = i * fw + j;
          const L = t => (b[t] * (1 - fx) + b[t + 1] * fx) * (1 - fy) + (b[t + fw] * (1 - fx) + b[t + fw + 1] * fx) * fy;
          const I = L(k), gx = (L(k + 1) - L(k - 1)) / 2, gy = (L(k + fw) - L(k - fw)) / 2, R = a[Y * qw + X];
          A.push(p, q, w, u, v, I, gx, gy, R); n++; sa += R; sb += I; saa += R * R; sbb += I * I;
        }
        if (n < 400) return { H: H0.slice(0, 9), ncc: ncc0, refinado: false };
        const ma = sa / n, mb = sb / n, da = Math.sqrt(saa / n - ma * ma) || 1, db = Math.sqrt(sbb / n - mb * mb) || 1;
        const M = new Float64Array(72), J = new Float64Array(8);
        for (let t = 0; t < A.length; t += 9) {
          const p = A[t], q = A[t + 1], w = A[t + 2], u = A[t + 3], v = A[t + 4], gx = A[t + 6] / db / w, gy = A[t + 7] / db / w;
          const r = (A[t + 8] - ma) / da - (A[t + 5] - mb) / db, pe = 1 / (1 + (r / 0.3) ** 2), g = -(gx * u + gy * v);
          J[0] = gx * p; J[1] = gx * q; J[2] = gx; J[3] = gy * p; J[4] = gy * q; J[5] = gy; J[6] = g * p; J[7] = g * q;
          for (let i = 0; i < 8; i++) { for (let j = i; j < 8; j++) M[i * 9 + j] += pe * J[i] * J[j]; M[i * 9 + 8] += pe * J[i] * r; }
        }
        for (let i = 0; i < 8; i++) { for (let j = 0; j < i; j++) M[i * 9 + j] = M[j * 9 + i]; M[i * 9 + i] *= 1.0001; }
        const d = resolver(M, 8); if (!d) break;
        let m = 0; for (let i = 0; i < 8; i++) { G[i] += d[i]; m = Math.max(m, Math.abs(d[i])); }
        if (m < 1e-3) break;
      }
      const N = norma(mul(G, T)); if (!N || N.some(v => !isFinite(v))) break;
      const s = correlacao(Q, qw, qh, F, fw, fh, N), mov = Math.max(...cr.map((p, i) => { const a = proj(N, p[0], p[1]); return Math.hypot(a[0] - c0[i][0], a[1] - c0[i][1]); }));
      if (s > (ncc ?? ncc0) && mov < 8 * Math.max(1, z)) { H = N; ncc = s; }
    }
    return { H, ncc: ncc ?? ncc0, refinado: ncc != null };
  }
  // Correlação dos pixels sobrepostos (1 = idênticos), imune a brilho e contraste
  function correlacao(Q, qw, qh, F, fw, fh, H) {
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0; const st = Math.max(1, Math.round(Math.sqrt(qw * qh / 40000)));
    for (let y = 0; y < qh; y += st) for (let x = 0; x < qw; x += st) {
      const z = H[6] * x + H[7] * y + H[8], u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
      if (!(u >= 0 && v >= 0 && u < fw - 1 && v < fh - 1)) continue;
      const i = v | 0, j = u | 0, fy = v - i, fx = u - j, k = i * fw + j;
      const I = (F[k] * (1 - fx) + F[k + 1] * fx) * (1 - fy) + (F[k + fw] * (1 - fx) + F[k + fw + 1] * fx) * fy, R = Q[y * qw + x];
      n++; a += R; b += I; aa += R * R; bb += I * I; ab += R * I;
    }
    if (n < 50) return 0;
    const va = aa - a * a / n, vb = bb - b * b / n;
    return va > 1e-6 && vb > 1e-6 ? (ab - a * b / n) / Math.sqrt(va * vb) : 0;
  }

  // ---------- aparência geral, só para sugerir "parecidas" ----------
  function aparencia(rgba, w, h) {
    const N = 4, v = new Float32Array(N * N * 11), g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, c = ((y * N / h | 0) * N + (x * N / w | 0)) * 11, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w];
      v[c + (Math.floor((Math.atan2(gy, gx) + Math.PI) * 8 / Math.PI) & 7)] += Math.hypot(gx, gy);
      v[c + 8] += g[i]; v[c + 9] += rgba[4 * i] - g[i]; v[c + 10] += rgba[4 * i + 2] - g[i];
    }
    const nz = f => { let s = 0; for (let i = 0; i < v.length; i++) if (f(i % 11)) s += v[i] * v[i]; s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) if (f(i % 11)) v[i] /= s; };
    let m = 0; for (let c = 8; c < v.length; c += 11) m += v[c] / 16; for (let c = 8; c < v.length; c += 11) v[c] -= m;
    const area = w * h / 16; for (let i = 0; i < v.length; i++) if (i % 11 > 7) v[i] /= area * 255;
    nz(k => k < 8); for (let i = 0; i < v.length; i++) if (i % 11 > 7) v[i] *= 1.6;
    let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i] /= s;
    return v;
  }
  function cosseno(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function aprovado(g) { return !!g && g.inliers >= AJUSTE.minInliers && g.nfa >= AJUSTE.minNFA; }

  // Busca completa num conjunto de quadros: triagem -> geometria, também com a imagem espelhada.
  function preparar(cinza, w, h) { return [extrair(cinza, w, h, 1200), extrair(espelhar(cinza, w, h), w, h, 1200)]; }
  function buscar(lados, quadros, avisar) {
    const w = lados[0].w, fila = [];
    quadros.forEach((f, i) => lados.forEach((q, e) => fila.push([triagem(q, f.f), i, e])));
    fila.sort((a, b) => b[0] - a[0]);
    const res = new Map(), curta = fila.slice(0, AJUSTE.curta);
    curta.forEach(([, i, e], k) => {
      const g = geometria(lados[e], quadros[i].f);
      if (aprovado(g) && !(res.get(i)?.inliers >= g.inliers)) {
        if (e) { const E = [-1, 0, w - 1, 0, 1, 0, 0, 0, 1]; g.H = mul(g.H, E); g.pontos.forEach(p => { p[0] = w - 1 - p[0]; }); }
        else g.H = g.H.slice(0, 9);
        res.set(i, { ...g, espelhado: !!e, id: quadros[i].id });
      }
      if (avisar) avisar((k + 1) / curta.length);
    });
    return { achados: [...res.values()], pontos: lados[0].n };
  }
  return { AJUSTE, extrair, triagem, casar, geometria, refinar, correlacao, aparencia, cosseno, aprovado, preparar, buscar, espelhar, proj, inv3, mul, norma };
}
if (typeof module !== 'undefined') module.exports = criarMotor;
