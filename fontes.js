// Acervos abertos consultados direto do navegador, sem conta nem chave. Procuram por ASSUNTO (texto);
// quem decide se a cena, a pose ou o corpo batem é o nosso motor.
function criarFontes(pedir = (...a) => fetch(...a)) {
  const web = u => { try { return /^https:$/.test(new URL(u).protocol); } catch (e) { return false; } };
  const texto = s => String(s || '').replace(/<[^>]*>/g, '').replace(/^File:|\.\w{3,4}$/g, '').slice(0, 160);
  const json = async (u, p) => { const r = await pedir(u + '?' + new URLSearchParams(p), { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('resposta ' + r.status); return r.json(); };
  const commons = (busca, limite) => json('https://commons.wikimedia.org/w/api.php', { action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: busca, gsrnamespace: 6, gsrlimit: limite, prop: 'videoinfo', viprop: 'url|mime|derivatives', viurlwidth: 640 })
    .then(j => Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => ({ p, v: p.videoinfo?.[0] })).filter(x => x.v));
  const FONTES = {
    Openverse: async q => (await Promise.all([1, 2, 3].map(n => json('https://api.openverse.org/v1/images/', { q, page_size: 20, page: n }).catch(e => { if (n === 1) throw e; return {}; }))))
      .flatMap(j => j.results || []).map(x => ({ url: x.thumbnail || x.url, reserva: x.url, pagina: x.foreign_landing_url, titulo: x.title })),
    'Wikimedia Commons': async q => (await commons(q + ' filetype:bitmap', 40)).map(({ p, v }) => ({ url: v.thumburl || v.url, pagina: v.descriptionurl, titulo: p.title })),
    'Vídeos do Commons': async q => (await commons(q + ' filetype:video', 8)).map(({ p, v }) => {
      const d = (v.derivatives || []).filter(d => web(d.src) && /^video\/(webm|mp4)/.test(d.type || '') && d.height >= 200).sort((a, b) => a.height - b.height)[0];
      return { url: v.thumburl, video: d?.src || v.url, pagina: v.descriptionurl, titulo: p.title };
    }),
    Dailymotion: async q => ((await json('https://api.dailymotion.com/videos', { search: q, limit: 50, fields: 'id,title,url,thumbnail_720_url' })).list || []).map(x => ({ url: x.thumbnail_720_url, pagina: x.url, titulo: x.title }))
  };
  async function procurar(q) {
    const nomes = Object.keys(FONTES), rs = await Promise.allSettled(nomes.map(n => FONTES[n](q))), visto = new Set(), filas = rs.map(r => r.status === 'fulfilled' ? r.value : []), itens = [];
    for (let i = 0; filas.some(f => i < f.length); i++) for (const f of filas) { // intercala as fontes
      const x = f[i]; if (!x || !web(x.url) || visto.has(x.url)) continue; visto.add(x.url);
      itens.push({ url: x.url, reserva: web(x.reserva) ? x.reserva : null, video: web(x.video) ? x.video : null, pagina: web(x.pagina) ? x.pagina : x.url, titulo: texto(x.titulo) });
    }
    return { itens: itens.slice(0, 150), falhas: nomes.filter((_, i) => rs[i].status === 'rejected'), total: nomes.length };
  }
  return { procurar };
}
if (typeof module !== 'undefined') module.exports = criarFontes;
