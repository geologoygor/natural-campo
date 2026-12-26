/* COFRE da lista (v1.31.0, 26/12/2026) — Campo · Natural Engenharia
   Por que existe: este site é público. O nome do cliente, a pasta da obra, a equipe, a agenda e o patrimônio
   chegam CIFRADOS do escritório; só o celular que tem o código da equipe mostra. Sem o código o app funciona
   igual: cada obra aparece pelo número da proposta e nada do que está guardado se perde.
   - O código fica no próprio celular (Ajustes > Código da equipe) e vale para o app e para o inventário.
   - Celular que já usava o app ganha o código sozinho: ele prova que é da equipe pela lista que já tinha (chaves.json).
   - Depois de aberta, a lista fica guardada no celular como antes e funciona sem internet. */
window.COFRE = (function () {
  const LK = 'nc_codigo', SAL = 'natural-campo-v1', VOLTAS = 200000, te = new TextEncoder(), td = new TextDecoder();
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bonito = s => (norm(s).match(/.{1,4}/g) || []).join('-');
  const codigo = () => { try { return norm(localStorage.getItem(LK)); } catch (e) { return ''; } };
  const guardar = c => { try { localStorage.setItem(LK, norm(c)); } catch (e) {} };
  const sha = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(t)));
  const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const abrirCaixa = async (chave, cx) => { const [iv, d] = cx.split('.'); return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(iv) }, chave, b64(d))); };
  let mem = null;
  async function chaveDe(cod) { if (mem && mem.c === cod) return mem.k;
    const m = await crypto.subtle.importKey('raw', te.encode(cod), 'PBKDF2', false, ['deriveBits']);
    const k = await aes(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(SAL), iterations: VOLTAS }, m, 256));
    mem = { c: cod, k }; return k; }
  /* prova de que o celular já era da equipe: a lista completa que ele tinha antes de 26/12/2026 */
  const provaDe = obras => (obras || []).filter(o => o && o.id && !/^OBfix/.test(o.id)).map(o => [o.id, o.nome || '', o.cliente || '', o.pastaId || ''].join('|')).sort().join('\n');
  async function codigoPelaLista(antigo) { if (!antigo || antigo.trancado || !(antigo.obras || []).length) return '';
    try { const p = provaDe(antigo.obras); const r = await fetch('chaves.json', { cache: 'no-cache' }); if (!r.ok) return '';
      const id = Array.from(await sha('id\n' + p)).slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
      const cx = ((await r.json()).w || {})[id]; if (!cx) return ''; return norm(await abrirCaixa(await aes(await sha('k\n' + p)), cx)); } catch (e) { return ''; } }
  /* recebe a lista do robô e a que o celular já tinha; devolve a lista pronta para usar (trancado = sem o código) */
  async function abrir(pac, antigo) {
    const m = /^(\S*)\s*#cif1\.(.+)$/.exec(String(pac && pac.patrimonioProx || '')); if (!m) return pac;
    pac.patrimonioProx = m[1]; let cod = codigo(), priv = null;
    const tenta = async c => { try { return JSON.parse(await abrirCaixa(await chaveDe(c), m[2])); } catch (e) { return null; } };
    if (cod) priv = await tenta(cod);
    if (!priv) { const c2 = await codigoPelaLista(antigo); if (c2 && c2 !== cod) { priv = await tenta(c2); if (priv) guardar(c2); } }
    if (priv) { const ids = new Set(priv.obras.map(o => o.id)); pac.obras = priv.obras.concat((pac.obras || []).filter(o => !ids.has(o.id)));
      pac.patrimonio = priv.patrimonio; pac.patrimonioProx = priv.patrimonioProx; pac.equipe = priv.equipe; delete pac.trancado; return pac; }
    /* sem o código: o que este celular já sabia continua aparecendo; o que é novo aparece pelo número */
    pac.trancado = true; const v = {}; ((antigo && antigo.obras) || []).forEach(o => { if (!o.semNome) v[o.id] = o; });
    pac.obras = (pac.obras || []).map(o => v[o.id] ? Object.assign({}, o, v[o.id], { linhas: o.linhas, sops: o.sops }) : Object.assign({}, o, { semNome: true }));
    if (antigo) { pac.sops = Object.assign({}, antigo.sops, pac.sops); if ((antigo.equipe || []).length) pac.equipe = antigo.equipe; if ((antigo.patrimonio || []).length) { pac.patrimonio = antigo.patrimonio; pac.patrimonioProx = antigo.patrimonioProx; } }
    return pac; }
  /* link para liberar um celular novo: .../natural-campo/#c=XXXX-XXXX-XXXX (o que vem depois do # não vai para nenhum servidor) */
  try { const h = /^#c=([A-Za-z0-9-]{8,40})$/.exec(location.hash || ''); if (h) { guardar(h[1]); history.replaceState(null, '', location.pathname + location.search); } } catch (e) {}
  return { abrir, codigo, guardar, bonito, norm };
})();
