// Acervos abertos consultados direto do navegador, sem conta nem chave. Procuram por ASSUNTO (texto);
// quem decide se a cena, a pose ou o corpo batem é o nosso motor.
function criarFontes(pedir = (...a) => fetch(...a), pausa = 15000, chavePexels = () => '', brasil = () => false) {
  const web = u => { try { return /^https:$/.test(new URL(u).protocol); } catch (e) { return false; } };
  const texto = s => String(s || '').replace(/<[^>]*>/g, '').replace(/^File:|\.\w{3,4}$/g, '').slice(0, 160);
  const cheias = new Set(); // recusou duas vezes: nas próximas levas não espera de novo
  const json = async (u, p, headers) => {
    const ir = () => pedir(u + '?' + new URLSearchParams(p), { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer', ...(headers && { headers }) });
    let r = await ir(); if (r.status === 429 && !cheias.has(u)) { await new Promise(k => setTimeout(k, pausa)); r = await ir(); if (r.status === 429) cheias.add(u); } // pedidos demais: respeita, espera e tenta uma vez
    if (!r.ok) throw new Error('resposta ' + r.status); return r.json();
  };
  const commons = (busca, limite, leva) => json('https://commons.wikimedia.org/w/api.php', { action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: busca, gsrnamespace: 6, gsrlimit: limite, gsroffset: leva * limite, prop: 'videoinfo', viprop: 'url|mime|derivatives', viurlwidth: 640 })
    .then(j => Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => ({ p, v: p.videoinfo?.[0] })).filter(x => x.v));
  // O Flickr só entrega a busca pública como script. Ele roda isolado num quadro sem acesso à página.
  const flickr = tags => new Promise((sim, nao) => {
    const f = document.createElement('iframe'), fim = (g, v) => { clearTimeout(t); removeEventListener('message', ouvir); f.remove(); g(v); }, t = setTimeout(() => fim(nao, new Error('sem resposta')), 12000);
    const ouvir = e => { if (e.source === f.contentWindow) Array.isArray(e.data?.itens) ? fim(sim, e.data.itens) : fim(nao, new Error('recusou')); }; addEventListener('message', ouvir);
    const u = 'https://www.flickr.com/services/feeds/photos_public.gne?' + new URLSearchParams({ tags, tagmode: 'all', format: 'json', jsoncallback: 'volta' });
    f.setAttribute('sandbox', 'allow-scripts'); f.hidden = true; f.srcdoc = `<script>function volta(j){parent.postMessage({itens:(j.items||[]).map(function(x){return{titulo:String(x.title),pagina:String(x.link),url:String(x.media&&x.media.m)}})},'*')}<\/script><script referrerpolicy="no-referrer" src="${u.replace(/&/g, '&amp;')}" onerror="parent.postMessage({},'*')"><\/script>`; document.body.append(f);
  });
  const VAZIAS = /^(de|da|do|das|dos|na|no|em|full|body|the|of|and)$/i;
  const FONTES = {
    Flickr: async (q, leva) => leva ? [] : (await flickr(q.split(/\s+/).filter(w => !VAZIAS.test(w)).slice(0, 2).join(','))).map(x => ({ url: x.url.replace(/_m(\.\w+)$/, '_b$1'), reserva: x.url.replace(/_m(\.\w+)$/, '_z$1'), pagina: x.pagina, titulo: x.titulo })), // só entrega as 20 mais novas
    // Banco de fotos com gente de corpo inteiro. Só entra se a pessoa colocar a própria chave gratuita, que fica no aparelho dela.
    Pexels: async (q, leva) => ((await json('https://api.pexels.com/v1/search', { query: q, ...(brasil() && { locale: 'pt-BR' }), per_page: 80, page: leva + 1, orientation: 'portrait' }, { Authorization: chavePexels() })).photos || []).map(x => ({ url: x.src?.large, reserva: x.src?.medium, pagina: x.url, titulo: x.alt })),
    'Internet Archive': async (q, leva) => ((await json('https://archive.org/advancedsearch.php', { q: `(${q}) AND mediatype:(movies OR image) AND NOT (nude OR erotic OR xxx OR porn)`, 'fl[]': 'identifier,title', rows: 40, page: leva + 1, output: 'json' })).response?.docs || []).map(x => ({ url: 'https://archive.org/services/img/' + encodeURIComponent(x.identifier), pagina: 'https://archive.org/details/' + encodeURIComponent(x.identifier), titulo: x.title })),
    Openverse: async (q, leva) => { // uma página por vez: em paralelo o site recusa quem não tem conta
      const l = [];
      for (let n = 1; n <= 2; n++) try { l.push(...(await json('https://api.openverse.org/v1/images/', { q, page: (leva % 6) * 2 + n })).results || []); } catch (e) { if (n === 1) throw e; break; }
      return l.map(x => ({ url: x.url || x.thumbnail, reserva: x.thumbnail, pagina: x.foreign_landing_url, titulo: x.title }));
    },
    'Wikimedia Commons': async (q, leva) => (await commons(q + ' filetype:bitmap', 50, leva)).map(({ p, v }) => ({ url: v.thumburl || v.url, pagina: v.descriptionurl, titulo: p.title })),
    'Vídeos do Commons': async (q, leva) => (await commons(q + ' filetype:video', 8, leva)).map(({ p, v }) => {
      const d = (v.derivatives || []).filter(d => web(d.src) && /^video\/(webm|mp4)/.test(d.type || '') && d.height >= 200).sort((a, b) => a.height - b.height)[0];
      return { url: v.thumburl, video: d?.src || v.url, pagina: v.descriptionurl, titulo: p.title };
    }),
    Dailymotion: async (q, leva) => ((await json('https://api.dailymotion.com/videos', { search: q, ...(brasil() && { localization: 'pt_BR' }), limit: 50, page: leva + 1, fields: 'id,title,url,thumbnail_720_url' })).list || []).map(x => ({ url: x.thumbnail_720_url, pagina: x.url, titulo: x.title }))
  };
  async function procurar(q, leva = 0) {
    const nomes = Object.keys(FONTES).filter(n => n !== 'Pexels' || chavePexels()), rs = await Promise.allSettled(nomes.map(n => FONTES[n](q, leva))), visto = new Set(), filas = rs.map(r => r.status === 'fulfilled' ? r.value : []), itens = [];
    for (let i = 0; filas.some(f => i < f.length); i++) for (const [n, f] of filas.entries()) { // intercala as fontes
      const x = f[i]; if (!x || !web(x.url) || visto.has(x.url)) continue; visto.add(x.url);
      itens.push({ url: x.url, reserva: web(x.reserva) ? x.reserva : null, video: web(x.video) ? x.video : null, pagina: web(x.pagina) ? x.pagina : x.url, titulo: texto(x.titulo), fonte: nomes[n] });
    }
    return { itens: itens.slice(0, 220), falhas: nomes.filter((_, i) => rs[i].status === 'rejected'), motivos: rs.map((r, i) => r.status === 'rejected' ? `${nomes[i]}: ${String(r.reason?.message || r.reason).slice(0, 80)}` : `${nomes[i]}: ${filas[i].length}`), total: nomes.length };
  }
  return { procurar };
}
if (typeof module !== 'undefined') module.exports = criarFontes;
