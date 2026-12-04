/* ============================================================
   levantamento3d.js — CAPTURA GUIADA PARA LEVANTAMENTO 3D (v1.29.0)
   Natural Engenharia · app de campo
   Pedido do Ygor (03/12/2026): módulo para qualquer pessoa, sem conhecimento técnico, tirar
   as fotos certas para o modelo 3D (fotogrametria), com celular na mão, sem tripé, sem RTK.
   - roteiro em passos com contador e sinal verde (igual às "5 fotos")
   - fotos SEM carimbo e na resolução cheia (são dado de medição; o carimbo atrapalha a medida)
   - o app conta os LUGARES de onde a pessoa fotografou (foto de um lugar só não dá profundidade)
   - zoom travado: 1× em todos os passos; 3× só no passo "No alto"
   - medida de referência (trena, porta) digitada junto da foto: é ela que dá a escala
   - nunca trava: só avisa o que falta; envio vai sozinho; "Encerrar" manda o resumo (manifesto JSON)
   Arquivos no Drive: 03_CAMPO da obra, com nome 3D_<levantamento>_<passo>_NN.jpg + 3D_<levantamento>_manifesto.json
   Processamento: skill levantamento-3d-por-fotos-natural (motor l3d).
   ============================================================ */
(function(){
const PASSOS = [
  { k:'volta', t:'Fotos de vários lugares', meta:4, unid:'lugares', zoom:1,
    como:'Fique num lugar e tire 2 fotos pegando tudo. Depois ANDE uns 8 a 10 passos para o lado, toque em "Mudei de lugar" e repita. Faça em pelo menos 4 lugares diferentes. Cada foto tem que mostrar um pedaço da anterior.' },
  { k:'frente', t:'Uma foto reta de cada lado', meta:2, unid:'fotos', zoom:1,
    como:'Fique bem de frente para cada lado (parede, muro, fachada), longe o bastante para caber INTEIRO na foto. Celular reto, sem inclinar.' },
  { k:'medida', t:'Medida de referência', meta:1, unid:'medidas', zoom:1, medida:true,
    como:'Estique a trena em algo grande (2 a 5 m), na parede ou no chão, e fotografe de frente mostrando a trena inteira. Depois escreva quanto mede. Sem trena: fotografe uma porta de frente e escreva a largura dela.' },
  { k:'detalhes', t:'Detalhes de perto', meta:6, unid:'fotos', zoom:1,
    como:'Chegue perto e tire 1 foto de cada coisa: canos, registros, caixas, tampas, quadros, placas, boias, ralos. Depois tire 1 foto de mais longe mostrando onde ela fica.' },
  { k:'alto', t:'Detalhes no alto (zoom 3×)', meta:3, unid:'fotos', zoom:3, opcional:true,
    como:'Para o que está alto e não dá para chegar perto: telhado, calha, beiral, fios, topo de caixa d\'água. O app liga o zoom sozinho. Segure firme e fotografe.' },
  { k:'chao', t:'O chão', meta:3, unid:'fotos', zoom:1,
    como:'Aponte para o chão, um pouco à frente, onde ele muda: terra, concreto, brita, grama, degrau, calçada. 1 foto em cada mudança.' },
  { k:'sombra', t:'Uma foto com sombra', meta:1, unid:'fotos', zoom:1, opcional:true,
    como:'Se tiver sol: fotografe um poste, pilar ou estaca junto com a sombra dele INTEIRA no chão. Dia nublado: pule este passo.' },
];
const TIPOS = [
  ['predio','Prédio ou fachada','ande em arco na frente do prédio, sem chegar perto demais (o prédio inteiro cabendo)'],
  ['area','Área aberta / pátio','ande em volta da área, pelas bordas'],
  ['interno','Dentro de uma sala','fotografe de cada canto da sala, apontando para o canto oposto'],
  ['equip','Equipamento / caixa d\'água / poço','ande em volta do equipamento, de 8 em 8 passos'],
];
const DICAS = ['Celular DEITADO (horizontal).','Não use o zoom do celular: o app cuida disso.','Nada de foto contra o sol.','Sem pressa: foto tremida não serve.'];

const chave = ob => 'l3d_'+ob.id;
function estado(ob){ return LS.get(chave(ob), { ativo:null, levs:{} }); }
function gravar(ob, e){ LS.set(chave(ob), e); }
function atual(ob){ const e=estado(ob); return e.ativo ? e.levs[e.ativo] : null; }
const PASSO = k => PASSOS.find(p=>p.k===k);
function contagem(lev, k){ const f=(lev.fotos&&lev.fotos[k])||[]; if(k==='volta') return new Set(f.map(x=>x.lugar)).size; if(k==='medida') return (lev.refs||[]).filter(r=>r.metros>0).length; return f.length; }
const feito = (lev,p) => contagem(lev,p.k) >= p.meta;
function distM(a,b){ if(!a||!b) return null; const R=6371000, r=Math.PI/180, dLa=(b.lat-a.lat)*r, dLo=(b.lon-a.lon)*r; const s=Math.sin(dLa/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLo/2)**2; return 2*R*Math.asin(Math.sqrt(s)); }

/* ---------------- tela da aba 3D ---------------- */
function tela(ob){
  const e=estado(ob), lev=atual(ob);
  let h='';
  if(!lev){
    h+=`<div class="card"><h2>Levantamento 3D por fotos</h2><div class="nota">O app vai te guiar, passo a passo, nas fotos que o escritório precisa para montar a maquete 3D desta obra. Leva de 15 a 30 minutos.</div>
      <div style="margin-top:10px;font-weight:700">O que vai ser levantado?</div>
      <div id="l3dTipos">${TIPOS.map((t,i)=>`<button type="button" class="${i===0?'':'sec'}" data-l3dtipo="${t[0]}" style="display:block;width:100%;margin:6px 0;text-align:left">${i===0?'✓ ':''}${esc(t[1])}</button>`).join('')}</div>
      <div style="margin-top:10px;font-weight:700">Nome curto (ex.: casa de bombas, reservatórios)</div>
      <input id="l3dNome" type="text" maxlength="40" style="width:100%;padding:10px;font-size:16px" placeholder="o que é">
      <button id="l3dComecar" style="width:100%;margin-top:12px">Começar</button></div>`;
    const ant=Object.values(e.levs).filter(l=>l.encerrado);
    if(ant.length) h+=`<div class="card"><h2>Já feitos nesta obra</h2>${ant.map(l=>`<div class="muted">✓ ${esc(l.nome)} · ${esc(fmtCurto(l.criado))} · ${Object.values(l.fotos||{}).reduce((a,f)=>a+f.length,0)} fotos</div>`).join('')}</div>`;
    return h;
  }
  const tipo=TIPOS.find(t=>t[0]===lev.tipo)||TIPOS[0];
  const ok=PASSOS.filter(p=>!p.opcional).every(p=>feito(lev,p));
  const nF=Object.values(lev.fotos||{}).reduce((a,f)=>a+f.length,0);
  h+=`<div class="card"><h2>3D · ${esc(lev.nome)}</h2><div class="muted">${esc(tipo[1])} · ${nF} fotos · as fotos sobem sozinhas</div>
     <div class="nota" style="margin-top:6px">${DICAS.map(d=>'• '+esc(d)).join('<br>')}</div></div>`;
  PASSOS.forEach((p,i)=>{
    const n=contagem(lev,p.k), cheio=n>=p.meta;
    const como = p.k==='volta' ? p.como+' Aqui: '+tipo[2]+'.' : p.como;
    h+=`<div class="card" style="border-left:6px solid ${cheio?'var(--ok,#19A978)':'var(--line,#d6dde6)'}">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">${i+1}. ${esc(p.t)}${p.opcional?' <span class="muted">(se der)</span>':''}</h2>
      <b style="color:${cheio?'var(--ok,#19A978)':'inherit'};white-space:nowrap">${cheio?'✓ ':''}${n} de ${p.meta} ${p.unid}</b></div>
      <div class="nota" style="margin:6px 0 8px">${esc(como)}</div>`;
    if(p.k==='volta'){
      const L=lev.lugar||1, ult=(lev.lugares||[]).slice(-1)[0], aqui=posFresca(60000);
      const d=(ult&&ult.pos&&aqui&&(aqui.acc||99)<15)?distM(ult.pos,aqui):null;
      const nAqui=((lev.fotos.volta)||[]).filter(x=>x.lugar===L).length;
      h+=`<div class="muted" style="margin-bottom:6px">Lugar ${L}: ${nAqui} foto(s) aqui${d!=null?` · você andou ~${Math.round(d)} m desde o lugar anterior`:''}</div>
          <div class="row"><button data-l3dcam="volta">📷 Fotografar</button><button class="sec" id="l3dMudei" ${nAqui?'':'disabled'}>🚶 Mudei de lugar</button></div>`;
    } else if(p.medida){
      h+=`<div class="row" style="gap:6px;flex-wrap:wrap"><input id="l3dRefO" type="text" placeholder="o que é (trena na parede, porta...)" style="flex:2;min-width:160px;padding:9px;font-size:15px">
          <input id="l3dRefM" type="text" inputmode="decimal" placeholder="metros" style="flex:1;min-width:90px;padding:9px;font-size:15px"></div>
          <div class="row" style="margin-top:6px"><button data-l3dcam="medida">📷 Fotografar a medida</button></div>
          ${(lev.refs||[]).map(r=>`<div class="muted">✓ ${esc(r.oque||'medida')}: ${r.metros?String(r.metros).replace('.',',')+' m':'<b style="color:var(--err)">falta escrever a medida</b>'}</div>`).join('')}`;
    } else {
      h+=`<div class="row"><button data-l3dcam="${p.k}">📷 Fotografar</button><button class="sec" data-l3dgal="${p.k}">🖼 Da galeria</button></div>`;
    }
    h+=`</div>`;
  });
  h+=`<input type="file" id="l3dGalIn" accept="image/*" multiple class="hide">`;
  const falta=PASSOS.filter(p=>!p.opcional&&!feito(lev,p)).map(p=>p.t);
  h+=`<div class="card"><button id="l3dEncerrar" style="width:100%">${ok?'✓ Terminei — encerrar e enviar':'Encerrar e enviar mesmo assim'}</button>
      ${falta.length?`<div class="nota" style="margin-top:6px">Ainda falta: ${falta.map(esc).join(' · ')}. Pode encerrar assim mesmo; o escritório vê o que faltou.</div>`:''}
      <button class="sec" id="l3dResumo" style="width:100%;margin-top:6px">Enviar o resumo agora (sem encerrar)</button>
      <div class="nota" style="margin-top:8px">Tem iPhone Pro? Se quiser, faça também um escaneamento com um app de 3D (LiDAR) e mande o arquivo pela aba Fotos. É opcional.</div></div>`;
  return h;
}
function fmtCurto(s){ try{ const d=new Date(s); return d.toLocaleDateString('pt-BR'); }catch(e){ return ''; } }

function ligar(ob){
  const c=document.getElementById('l3dComecar');
  if(c) c.onclick=()=>{ const nome=(document.getElementById('l3dNome').value||'').trim(); if(!nome){ toast('Escreva um nome curto (ex.: casa de bombas)'); return; }
    const tipo=(document.querySelector('[data-l3dtipo]:not(.sec)')||{dataset:{}}).dataset.l3dtipo||'predio';
    const e=estado(ob); const id='L3'+Date.now().toString(36);
    e.levs[id]={ id, nome, tipo, criado:new Date().toISOString(), quem:S.quem, fotos:{}, refs:[], lugar:1, lugares:[{n:1,pos:posFresca(60000),em:new Date().toISOString()}] }; e.ativo=id; gravar(ob,e);
    iniciarGPS(); render(); window.scrollTo(0,0); };
  document.querySelectorAll('[data-l3dtipo]').forEach(b=>b.onclick=()=>{ document.querySelectorAll('[data-l3dtipo]').forEach(x=>{ x.classList.add('sec'); x.textContent=x.textContent.replace(/^✓ /,''); }); b.classList.remove('sec'); b.textContent='✓ '+b.textContent; });
  document.querySelectorAll('[data-l3dcam]').forEach(b=>b.onclick=()=>abrir(ob,b.dataset.l3dcam));
  document.querySelectorAll('[data-l3dgal]').forEach(b=>b.onclick=()=>{ const inp=document.getElementById('l3dGalIn'); inp.dataset.passo=b.dataset.l3dgal; inp.value=''; inp.click(); });
  const gi=document.getElementById('l3dGalIn');
  if(gi) gi.onchange=async()=>{ const p=PASSO(gi.dataset.passo); const lev=atual(ob); if(!p||!lev||!gi.files.length) return;
    toast('Guardando '+gi.files.length+' foto(s)…'); await daGaleria([...gi.files], '3d', '3D · '+p.t, extraDe(ob,p)); };
  const m=document.getElementById('l3dMudei');
  if(m) m.onclick=()=>{ const e=estado(ob), lev=e.levs[e.ativo]; lev.lugar=(lev.lugar||1)+1; (lev.lugares=lev.lugares||[]).push({n:lev.lugar,pos:posFresca(60000),em:new Date().toISOString()}); gravar(ob,e);
    toast(`Lugar ${lev.lugar}: tire 2 fotos daqui`); render(); };
  const rm=document.getElementById('l3dRefM');
  const salvarRef=()=>{ /* a medida digitada vale para a última foto de medida sem valor; sem foto ainda, fica guardada para a próxima */
    const e=estado(ob), lev=e.levs[e.ativo]; const o=(document.getElementById('l3dRefO').value||'').trim(); const v=parseFloat(String(rm.value).replace(',','.'));
    lev.refPend={oque:o, metros:isFinite(v)&&v>0?v:null};
    const sem=(lev.refs||[]).slice().reverse().find(r=>!r.metros);
    if(sem && lev.refPend.metros){ sem.metros=lev.refPend.metros; sem.oque=sem.oque||o; lev.refPend=null; gravar(ob,e); render(); toast('Medida anotada ✓'); return; }
    gravar(ob,e); };
  if(rm){ const lev=atual(ob); if(lev&&lev.refPend){ rm.value=lev.refPend.metros||''; document.getElementById('l3dRefO').value=lev.refPend.oque||''; } rm.onchange=salvarRef; document.getElementById('l3dRefO').onchange=salvarRef; }
  const en=document.getElementById('l3dEncerrar'); if(en) en.onclick=()=>encerrar(ob,true);
  const rs=document.getElementById('l3dResumo'); if(rs) rs.onclick=()=>encerrar(ob,false);
}

function extraDe(ob,p){ const lev=atual(ob); return { l3d:{ lev:lev.id, nome:lev.nome, tipo:lev.tipo, passo:p.k, lugar:p.k==='volta'?(lev.lugar||1):null, zoom:p.zoom } }; }
function abrir(ob,k){ const p=PASSO(k); if(!atual(ob)) return; CAM.extra=extraDe(ob,p); abrirCamera('3d','3D · '+p.t); setTimeout(painelCam,300); }

/* ---------------- câmera: zoom travado e aviso de celular em pé ---------------- */
async function aposStream(track){
  const x=CAM.extra&&CAM.extra.l3d; if(!x) return;
  try{ const cap=track.getCapabilities&&track.getCapabilities();
    if(cap&&cap.zoom){ const z=Math.max(cap.zoom.min||1, Math.min(cap.zoom.max, x.zoom||1)); await track.applyConstraints({advanced:[{zoom:z}]}); x.zoomReal=z;
      if((x.zoom||1)>1 && z<x.zoom) toast(`Este celular só chega a zoom ${z.toFixed(1)}× pelo app.`,3500); }
    else if((x.zoom||1)>1) toast('Este celular não deixa o app usar o zoom. Use a câmera do celular com zoom e mande pelo "Da galeria".',6000);
  }catch(e){}
}
let timerCam=null;
function painelCam(){
  let d=document.getElementById('l3dCam');
  if(!d){ d=document.createElement('div'); d.id='l3dCam'; d.style.cssText='position:absolute;left:8px;right:8px;top:62px;z-index:5;background:rgba(18,62,107,.88);color:#fff;border-radius:10px;padding:8px 10px;font-size:14px;line-height:1.3;pointer-events:none'; document.getElementById('cam').appendChild(d); }
  clearInterval(timerCam);
  const pinta=()=>{ const x=CAM.extra&&CAM.extra.l3d; const on=document.getElementById('cam').classList.contains('on');
    if(!x||!on){ d.style.display='none'; if(!on) clearInterval(timerCam); return; }
    const ob=obraAtual(); const lev=ob&&atual(ob); if(!lev){ d.style.display='none'; return; } const p=PASSO(x.passo);
    const n=contagem(lev,p.k); const emPe=window.innerHeight>window.innerWidth;
    const extra = p.k==='volta' ? ` · lugar ${lev.lugar||1}: ${((lev.fotos.volta)||[]).filter(f=>f.lugar===(lev.lugar||1)).length} foto(s)` : '';
    d.style.display='block';
    d.innerHTML=`<b>${esc(p.t)}</b> · ${n} de ${p.meta} ${p.unid}${extra}${x.zoomReal&&x.zoomReal>1?` · zoom ${x.zoomReal.toFixed(1)}×`:''}<div style="opacity:.9;font-size:13px;margin-top:3px">${esc(p.como.split('. ')[0])}. Foto sem carimbo (é para medir).</div>`+(emPe?`<div style="background:#e8b100;color:#10233d;border-radius:6px;padding:3px 6px;margin-top:5px;font-weight:700">↻ Deite o celular (horizontal)</div>`:'');
  };
  pinta(); timerCam=setInterval(pinta,700);
}

/* ---------------- guardar a foto do 3D (sem carimbo, resolução cheia) ---------------- */
async function guardarFoto(blobOriginal, opts){
  const ob=obraAtual(); if(!ob) return toast('Escolha a obra primeiro');
  const x=opts.extra.l3d; const e=estado(ob); const lev=e.levs[x.lev]; if(!lev) return toast('Levantamento 3D não encontrado nesta obra');
  let pos=null, data=new Date();
  if(opts.fonte==='camera') pos=posFresca();
  else { if(opts.dataOrig){ const m=/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(opts.dataOrig); if(m) data=new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5],+m[6]); }
         if(opts.gpsOrig) pos={lat:opts.gpsOrig.lat,lon:opts.gpsOrig.lon,alt:opts.gpsOrig.alt,acc:null}; else pos=posFresca(); }
  /* câmera do app: quadro cru + EXIF (data/GPS). Galeria: arquivo do jeito que veio (EXIF com a lente do celular, o melhor para medir). */
  const blob = opts.fonte==='camera' ? await inserirExif(blobOriginal,{data, gps:pos?{lat:pos.lat,lon:pos.lon,alt:pos.alt}:null, desc:`3D ${lev.nome} · ${x.passo} · ${ob.nome}`}) : blobOriginal;
  let thumb=null, W=null, H=null; try{ const bmp=await bitmapDe(blobOriginal); W=bmp.width; H=bmp.height; thumb=await miniatura(bmp); }catch(_){}
  let cam=null; try{ const t=CAM.stream&&CAM.stream.getVideoTracks()[0]; if(t&&opts.fonte==='camera'){ const s=t.getSettings(); cam={w:s.width,h:s.height,zoom:s.zoom||null,facing:s.facingMode||null,rotulo:t.label||null}; } }catch(_){}
  const lista=(lev.fotos[x.passo]=lev.fotos[x.passo]||[]);
  const id='F'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const ext=opts.fonte==='camera'?'jpg':((blobOriginal.type.split('/')[1]||'jpg').replace('jpeg','jpg'));
  const nome=`3D_${slug(lev.nome)}_${x.passo}_${String(lista.length+1).padStart(2,'0')}${sufixo(id)}.${ext}`;
  let ref=null;
  if(x.passo==='medida'){ const rp=lev.refPend||{}; ref={foto:nome, oque:rp.oque||'', metros:rp.metros||null}; (lev.refs=lev.refs||[]).push(ref); lev.refPend=null; }
  const meta={ lat:pos?.lat??null, lon:pos?.lon??null, acc:pos?.acc??null, alt:pos?.alt??null, quando:data.toISOString(), origem:opts.fonte, app:APP_VERSAO,
    extra:{ l3d:Object.assign({}, x, {largura:W, altura:H, camera:cam, aparelho:navigator.userAgent, ref}) } };
  await guardar({ id, tipo:'foto', obraId:ob.id, obraNome:ob.nome, pastaId:ob.pastaId||null, quem:S.quem, slot:'3d', slotTitulo:opts.slotTitulo||('3D · '+x.passo), nome, mime:blob.type||'image/jpeg', blob, thumb, meta, status:'pendente', criadoEm:new Date().toISOString() });
  lista.push({ id, nome, lugar:x.lugar, quando:data.toISOString(), lat:pos?.lat??null, lon:pos?.lon??null, acc:pos?.acc??null });
  gravar(ob,e);
  await recarregarFila(); if(!document.getElementById('cam').classList.contains('on')) render();
  if(x.passo==='medida' && !ref.metros) toast('Foto da medida guardada. Agora ESCREVA quanto mede, no passo 3.',4500);
  else toast('Foto 3D guardada ✓'+(pos?'':' (sem coordenada)'));
  if(navigator.onLine) enviarFila();
  return { id, thumb };
}

/* ---------------- encerrar: manifesto para o processamento ---------------- */
async function encerrar(ob, fechar){
  const e=estado(ob), lev=e.levs[e.ativo]; if(!lev) return;
  const avisos=[];
  PASSOS.forEach(p=>{ const n=contagem(lev,p.k); if(n<p.meta && !p.opcional) avisos.push(`${p.t}: ${n} de ${p.meta} ${p.unid}`); });
  if((lev.refs||[]).some(r=>!r.metros)) avisos.push('foto de medida sem o valor escrito');
  const lg=(lev.lugares||[]).filter(l=>l.pos); let dmax=0; for(const a of lg) for(const b of lg) dmax=Math.max(dmax, distM(a.pos,b.pos)||0);
  if(lg.length>1 && dmax<4) avisos.push(`os lugares estão a menos de 4 m um do outro pelo GPS (${dmax.toFixed(1)} m): profundidade pode ficar fraca`);
  const man={ tipo:'levantamento3d', versao:1, obraId:ob.id, obra:ob.nome, levantamento:lev.id, nome:lev.nome, objeto:lev.tipo, quem:lev.quem||S.quem,
    iniciado:lev.criado, enviadoEm:new Date().toISOString(), encerrado:!!fechar, app:APP_VERSAO, aparelho:navigator.userAgent,
    passos:Object.fromEntries(PASSOS.map(p=>[p.k,{titulo:p.t, meta:p.meta, feito:contagem(lev,p.k), zoom:p.zoom, fotos:(lev.fotos[p.k]||[])}])),
    lugares:lev.lugares||[], referencias:lev.refs||[], distancia_max_entre_lugares_m:+dmax.toFixed(1), avisos,
    processar:'skill levantamento-3d-por-fotos-natural · motor l3d (l3d novo → zoom → foco/sfm → eixos/ajuste → medir → conferir)' };
  if(fechar && avisos.length && !confirm('Ainda falta:\n• '+avisos.join('\n• ')+'\n\nEncerrar e enviar assim mesmo?')) return;
  await enfileirarRegistro(man, `3D_${slug(lev.nome)}_manifesto${fechar?'':'_parcial'}.json`);
  if(fechar){ lev.encerrado=new Date().toISOString(); e.ativo=null; }
  gravar(ob,e); render(); window.scrollTo(0,0);
  toast(fechar?'Levantamento 3D encerrado ✓ — as fotos e o resumo seguem para o escritório':'Resumo enviado ✓ — o levantamento continua aberto',4500);
}

window.L3D = { tela, ligar, guardarFoto, aposStream, PASSOS };
})();
