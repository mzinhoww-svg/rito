// Painel geral do Rito (página /admin/). Fala com /api/admin/* (api/src/admin-geral.js). Sem dependências.
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ETAPAS = [
    ['novo', 'Novo'], ['contato', 'Em contato'], ['demo', 'Demonstração'],
    ['negociacao', 'Negociação'], ['cliente', 'Cliente'], ['perdido', 'Perdido'],
  ];
  const nomeEtapa = Object.fromEntries(ETAPAS);
  const reais = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const dataBR = (d) => (d ? new Date(String(d).length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '');
  const quando = (d) => {
    if (!d) return 'nunca';
    const min = Math.round((Date.now() - new Date(d)) / 60000);
    if (min < 60) return `há ${Math.max(1, min)} min`;
    if (min < 1440) return `há ${Math.round(min / 60)} h`;
    const dias = Math.round(min / 1440);
    return dias === 1 ? 'ontem' : `há ${dias} dias`;
  };
  const hoje = () => new Date().toISOString().slice(0, 10);
  const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const waLink = (l) => {
    if (!l.whatsapp) return null;
    const msg = `Olá, ${primeiro(l.nome)}! Aqui é do Rito. Vi que você começou o teste grátis${l.escritorio ? ` do ${l.escritorio}` : ''}. Posso te ajudar a configurar?`;
    return `https://wa.me/${l.whatsapp}?text=${encodeURIComponent(msg)}`;
  };

  // ---------- API ----------
  async function api(metodo, caminho, corpo) {
    const res = await fetch(`/api/admin/${caminho}`, {
      method: metodo,
      headers: corpo !== undefined || metodo !== 'GET' ? { 'Content-Type': 'application/json' } : {},
      body: corpo !== undefined ? JSON.stringify(corpo) : metodo !== 'GET' ? '{}' : undefined,
      credentials: 'same-origin',
    });
    const dados = await res.json().catch(() => ({}));
    if (res.status === 401 && !caminho.match(/^(codigo|entrar|senha)$/)) { mostrarEntrar(); throw new Error(dados.erro || 'Entre de novo.'); }
    if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
    return dados;
  }
  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------- entrar ----------
  let pedido = null;
  const erroEntrar = (m) => { const e = $('#erro-entrar'); e.textContent = m || ''; e.hidden = !m; };
  function mostrarEntrar() {
    $('#tela-app').hidden = true; $('#tela-entrar').hidden = false;
    $('#form-numero').hidden = false; $('#form-codigo').hidden = true; $('#form-senha').hidden = true; $('#usar-senha').hidden = false;
    const salvo = localStorage.getItem('rito-admin-num');
    if (salvo && !$('#num').value) $('#num').value = salvo;
  }
  $('#form-numero').addEventListener('submit', async (ev) => {
    ev.preventDefault(); erroEntrar();
    const b = ev.submitter || $('#form-numero button'); b.disabled = true;
    try {
      const r = await api('POST', 'codigo', { whatsapp: $('#num').value });
      localStorage.setItem('rito-admin-num', $('#num').value);
      pedido = r.pedido;
      $('#abrir-wa').href = r.wa_link; $('#codigo-wa').textContent = r.codigo;
      $('#form-numero').hidden = true; $('#form-codigo').hidden = false; $('#usar-senha').hidden = true;
    } catch (e) { erroEntrar(e.message); } finally { b.disabled = false; }
  });
  $('#otp').addEventListener('input', (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 6);
    e.target.value = d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d;
  });
  $('#form-codigo').addEventListener('submit', async (ev) => {
    ev.preventDefault(); erroEntrar();
    const b = ev.submitter || $('#form-codigo button[type=submit]'); b.disabled = true;
    try { await api('POST', 'entrar', { pedido, codigo: $('#otp').value }); $('#otp').value = ''; iniciar(); } catch (e) { erroEntrar(e.message); } finally { b.disabled = false; }
  });
  $('#trocar-numero').addEventListener('click', () => { erroEntrar(); mostrarEntrar(); });
  $('#usar-senha').addEventListener('click', () => {
    erroEntrar(); $('#form-numero').hidden = true; $('#form-codigo').hidden = true; $('#form-senha').hidden = false; $('#usar-senha').hidden = true;
    $('#num-senha').value = $('#num').value;
  });
  $('#voltar-wa').addEventListener('click', () => { erroEntrar(); mostrarEntrar(); });
  $('#form-senha').addEventListener('submit', async (ev) => {
    ev.preventDefault(); erroEntrar();
    try { await api('POST', 'senha', { whatsapp: $('#num-senha').value, senha: $('#senha').value }); $('#senha').value = ''; iniciar(); } catch (e) { erroEntrar(e.message === 'Rota não encontrada.' ? 'A senha reserva não está ligada nesta instalação.' : e.message); }
  });
  $('#sair').addEventListener('click', async () => { await api('POST', 'sair').catch(() => {}); mostrarEntrar(); });

  // ---------- abas ----------
  let abaAtual = 'visao';
  function irPara(aba) {
    abaAtual = aba;
    $$('.aba').forEach((b) => (b.dataset.aba === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $$('.secao').forEach((s) => { s.hidden = s.id !== `aba-${aba}`; });
    history.replaceState(null, '', `#${aba}`);
    window.scrollTo(0, 0);
    carregar(aba);
  }
  $$('.aba').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba)));

  async function carregar(aba) {
    try {
      if (aba === 'visao') await carregarVisao();
      else if (aba === 'funil') await carregarFunil();
      else if (aba === 'testes') await carregarTestes();
      else if (aba === 'escritorios') await carregarEscritorios();
      else if (aba === 'ajustes') await carregarAjustes();
    } catch (e) { if (!$('#tela-app').hidden) toast(e.message); }
  }

  // ---------- visão geral ----------
  async function carregarVisao() {
    const r = await api('GET', 'resumo');
    const e = r.escritorios;
    const kpi = (rot, val, det = '', cls = '') => `<div class="kpi ${cls}"><div class="rot">${esc(rot)}</div><div class="val">${esc(val)}</div>${det ? `<div class="det">${esc(det)}</div>` : ''}</div>`;
    $('#kpis').innerHTML = [
      kpi('Receita mensal', reais(r.mrr), `${e.clientes} cliente${e.clientes === 1 ? '' : 's'} pagante${e.clientes === 1 ? '' : 's'}`, 'destaque'),
      kpi('Em teste agora', e.em_teste, `${e.ativos} escritórios ativos`),
      kpi('Teste vence em 3 dias', e.vencendo, 'hora de ligar', e.vencendo ? 'alerta' : ''),
      kpi('Contatos para hoje', r.contatos_hoje, 'no funil', r.contatos_hoje ? 'alerta' : ''),
      kpi('Testes vencidos', e.vencidos, 'sem contratar'),
      kpi('Suspensos', e.suspensos, ''),
    ].join('');
    $('#visao-sub').textContent = e.vencendo ? `${e.vencendo} teste${e.vencendo === 1 ? ' vence' : 's vencem'} nos próximos 3 dias.` : 'Como estão as vendas e os testes.';

    const lado = (o) => r.ab.find((x) => x.origem === o) || { leads: 0, confirmados: 0, clientes: 0, semana: 0 };
    const A = lado('a'); const B = lado('b');
    const taxa = (x) => (x.leads ? Math.round((x.confirmados / x.leads) * 100) : 0);
    const vence = taxa(A) === taxa(B) ? null : taxa(A) > taxa(B) ? 'a' : 'b';
    const linha = (o, nome, rota, x) => `<div class="linha-ab ${vence === o && x.leads >= 1 ? 'vence' : ''}">
      <div class="nome">${nome}<small>${rota}</small></div><div class="num">${x.leads}</div><div class="num">${x.confirmados}</div><div class="num">${taxa(x)}%</div></div>`;
    $('#ab').innerHTML = `<div class="linha-ab"><div>Página</div><div class="num">Pedidos</div><div class="num">Confirm.</div><div class="num">Taxa</div></div>
      ${linha('a', 'Página A', '/conheca/', A)}${linha('b', 'Página B', '/conheca-b/', B)}`;

    const n = Object.fromEntries(r.funil.map((f) => [f.etapa, f.n]));
    const max = Math.max(1, ...ETAPAS.map(([k]) => n[k] || 0));
    $('#barras-funil').innerHTML = ETAPAS.map(([k, rot]) => `<div class="barra"><span>${rot}</span><div class="trilho"><div class="cheio" data-w="${((n[k] || 0) / max) * 100}"></div></div><span class="num">${n[k] || 0}</span></div>`).join('');
    $$('#barras-funil .cheio').forEach((d) => { d.style.width = `${d.dataset.w}%`; });
  }

  // ---------- funil ----------
  let leads = [];
  let etapaSel = 'novo';
  async function carregarFunil() {
    const r = await api('GET', 'leads');
    leads = r.leads;
    desenharFunil();
  }
  function selosLead(l) {
    const s = [];
    if (l.origem === 'a' || l.origem === 'b') s.push(`<span class="selo-s ${l.origem}">Página ${l.origem.toUpperCase()}</span>`);
    else s.push('<span class="selo-s">À mão</span>');
    if (l.situacao === 'teste') s.push(`<span class="selo-s ${l.dias <= 3 ? 'vencendo' : 'teste'}">Teste: ${l.dias} dia${l.dias === 1 ? '' : 's'}</span>`);
    else if (l.situacao === 'vencido') s.push('<span class="selo-s vencido">Teste vencido</span>');
    else if (l.situacao === 'cliente') s.push('<span class="selo-s cliente">Pagante</span>');
    else if (l.situacao === 'suspenso') s.push('<span class="selo-s suspenso">Suspenso</span>');
    else if (l.situacao === 'pendente') s.push('<span class="selo-s pendente">Não mandou o código</span>');
    else if (l.situacao === 'nao_confirmou') s.push('<span class="selo-s">Não confirmou</span>');
    if (l.proximo_contato) s.push(`<span class="selo-s data ${l.proximo_contato <= hoje() ? 'atrasado' : ''}">Falar ${l.proximo_contato === hoje() ? 'hoje' : dataBR(l.proximo_contato)}</span>`);
    return s.join('');
  }
  function cardLead(l) {
    const wa = waLink(l);
    return `<article class="card" data-lead="${l.id}" tabindex="0" role="button" aria-label="Abrir ${esc(l.nome || 'lead')}">
      <div class="card-cab"><div><div class="card-nome">${esc(l.nome || 'Sem nome')}</div>${l.escritorio || l.conta_nome ? `<div class="card-esc">${esc(l.escritorio || l.conta_nome)}</div>` : ''}</div>
        ${l.valor_mensal ? `<span class="mono">${reais(l.valor_mensal)}</span>` : ''}</div>
      ${l.ultima_nota ? `<div class="card-nota">${esc(l.ultima_nota)}</div>` : ''}
      <div class="card-pe">${selosLead(l)}${wa ? `<a class="wa-mini" href="${esc(wa)}" target="_blank" rel="noopener" data-parar>WhatsApp</a>` : ''}</div>
    </article>`;
  }
  function filtrados() {
    const q = $('#busca-funil').value.trim().toLowerCase();
    const qd = q.replace(/\D/g, '');
    return q ? leads.filter((l) => [l.nome, l.escritorio, l.conta_nome].some((v) => String(v || '').toLowerCase().includes(q)) || (qd.length >= 3 && String(l.whatsapp || '').includes(qd))) : leads;
  }
  function desenharFunil() {
    const lista = filtrados();
    const por = Object.fromEntries(ETAPAS.map(([k]) => [k, []]));
    lista.forEach((l) => por[l.etapa]?.push(l));
    // dentro da etapa: quem tem contato marcado primeiro (mais antigo no topo), depois os mais recentes
    Object.values(por).forEach((arr) => arr.sort((a, b) => (a.proximo_contato || '9') .localeCompare(b.proximo_contato || '9') || new Date(b.atualizado_em) - new Date(a.atualizado_em)));
    $('#etapas').innerHTML = ETAPAS.map(([k, rot]) => `<button class="chip" role="tab" data-etapa="${k}" aria-selected="${k === etapaSel}">${rot} <span class="q">${por[k].length}</span></button>`).join('');
    $('#quadro').innerHTML = ETAPAS.map(([k, rot]) => `<section class="raia" data-raia="${k}" ${k === etapaSel ? '' : 'hidden'} aria-label="${rot}">
      <div class="raia-topo"><b>${rot}</b><span>${por[k].length}${por[k].some((l) => l.valor_mensal) ? ` · ${reais(por[k].reduce((s, l) => s + (l.valor_mensal || 0), 0))}` : ''}</span></div>
      ${por[k].length ? por[k].map(cardLead).join('') : `<div class="raia-vazia">Nada em ${rot.toLowerCase()}.</div>`}</section>`).join('');
  }
  $('#etapas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-etapa]'); if (!b) return;
    etapaSel = b.dataset.etapa; desenharFunil();
    $(`[data-etapa="${etapaSel}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  });
  $('#busca-funil').addEventListener('input', desenharFunil);
  $('#quadro').addEventListener('click', (e) => {
    if (e.target.closest('[data-parar]')) return;
    const c = e.target.closest('[data-lead]'); if (c) abrirFicha(Number(c.dataset.lead));
  });
  $('#quadro').addEventListener('keydown', (e) => {
    const c = e.target.closest('[data-lead]');
    if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirFicha(Number(c.dataset.lead)); }
  });

  // ficha do lead
  async function abrirFicha(id) {
    const dlg = $('#ficha');
    let r;
    try { r = await api('GET', `leads/${id}`); await garantirPlanos(); } catch (e) { return toast(e.message); }
    const l = r.lead;
    $('#ficha-nome').textContent = l.nome || 'Sem nome';
    $('#ficha-esc').textContent = l.escritorio || l.conta_nome || (l.origem === 'manual' ? 'Lead criado à mão' : `Página ${l.origem.toUpperCase()}`);
    const wa = waLink(l);
    $('#ficha-corpo').innerHTML = `
      <div class="item-selos">${selosLead(l)}</div>
      ${wa ? `<a class="botao wa grande" href="${esc(wa)}" target="_blank" rel="noopener">Chamar no WhatsApp · ${esc(l.whatsapp_fmt)}</a>` : ''}
      <div class="grupo"><p class="rotulo">Etapa</p><div class="seg">${ETAPAS.map(([k, rot]) => `<button type="button" data-set-etapa="${k}" aria-pressed="${k === l.etapa}">${rot}</button>`).join('')}</div></div>
      <div class="dupla">
        <label class="campo"><span class="rotulo">Valor mensal (R$)</span><input id="f-valor" inputmode="decimal" placeholder="197" value="${l.valor_mensal ?? ''}"></label>
        <label class="campo"><span class="rotulo">Próximo contato</span><input id="f-data" type="date" value="${esc(l.proximo_contato || '')}"></label>
      </div>
      <div class="dupla">
        <label class="campo"><span class="rotulo">Nome</span><input id="f-nome" maxlength="120" value="${esc(l.nome || '')}"></label>
        <label class="campo"><span class="rotulo">Escritório</span><input id="f-escr" maxlength="120" value="${esc(l.escritorio || '')}"></label>
      </div>
      <label class="campo"><span class="rotulo">Plano de interesse</span><select id="f-plano"><option value="">Nenhum</option>${planosCache.filter((p) => p.ativo || p.id === l.plano_id).map((p) => `<option value="${p.id}" ${p.id === l.plano_id ? 'selected' : ''}>${esc(p.nome)} · ${reais(p.preco_mensal)}</option>`).join('')}</select></label>
      <label class="campo" id="f-motivo-campo" ${l.etapa === 'perdido' || l.motivo_perda ? '' : 'hidden'}><span class="rotulo">Motivo da perda</span><input id="f-motivo" maxlength="200" list="motivos" placeholder="Preço, sem tempo, escolheu outro…" value="${esc(l.motivo_perda || '')}"></label>
      <datalist id="motivos"><option value="Preço"><option value="Sem tempo para implantar"><option value="Escolheu outro sistema"><option value="Não respondeu"><option value="Escritório pequeno demais"></datalist>
      <dl class="info">
        <dt>Entrou</dt><dd>${dataBR(l.criado_em)}</dd>
        ${l.conta_id ? `<dt>Escritório</dt><dd>${esc(l.conta_nome || '')} (#${l.conta_id})</dd><dt>Último acesso</dt><dd>${quando(l.ultimo_acesso)}</dd>` : ''}
        ${l.teste_ate ? `<dt>Teste até</dt><dd>${new Date(l.teste_ate).toLocaleDateString('pt-BR')}</dd>` : ''}
      </dl>
      <form id="f-nota" class="grupo"><label class="campo"><span class="rotulo">Nova nota</span><textarea id="f-nota-txt" maxlength="2000" placeholder="O que conversaram, objeções, próximo passo…"></textarea></label>
        <button class="botao" type="submit">Salvar nota</button></form>
      <ul class="notas">${r.notas.map((n) => `<li><time>${new Date(n.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</time>${esc(n.texto)}</li>`).join('')}</ul>
      ${l.conta_id ? `<button class="botao" type="button" id="f-abrir-esc">Abrir a ficha do escritório</button>` : ''}
      ${l.origem === 'manual' ? '<button class="botao perigo" type="button" id="f-apagar">Apagar lead</button>' : ''}`;
    const salvar = async (dados, msg) => {
      try { await api('PATCH', `leads/${id}`, dados); toast(msg); await carregarFunil(); } catch (e) { toast(e.message); }
    };
    $$('[data-set-etapa]', dlg).forEach((b) => b.addEventListener('click', async () => {
      $$('[data-set-etapa]', dlg).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      await salvar({ etapa: b.dataset.setEtapa }, `Movido para ${nomeEtapa[b.dataset.setEtapa]}.`);
      $('#f-motivo-campo').hidden = b.dataset.setEtapa !== 'perdido' && !$('#f-motivo').value;
      if (b.dataset.setEtapa === 'perdido') $('#f-motivo').focus();
    }));
    $('#f-nome').addEventListener('change', (e) => salvar({ nome: e.target.value }, 'Nome salvo.'));
    $('#f-escr').addEventListener('change', (e) => salvar({ escritorio: e.target.value }, 'Escritório salvo.'));
    $('#f-plano').addEventListener('change', (e) => salvar({ plano_id: e.target.value || null }, 'Plano salvo.'));
    $('#f-motivo').addEventListener('change', (e) => salvar({ motivo_perda: e.target.value }, 'Motivo salvo.'));
    $('#f-abrir-esc')?.addEventListener('click', () => { dlg.close(); abrirFichaEsc(l.conta_id); });
    $('#f-valor').addEventListener('change', (e) => salvar({ valor_mensal: e.target.value }, 'Valor salvo.'));
    $('#f-data').addEventListener('change', (e) => salvar({ proximo_contato: e.target.value || null }, 'Data salva.'));
    $('#f-nota').addEventListener('submit', async (e) => {
      e.preventDefault();
      const t = $('#f-nota-txt').value.trim(); if (!t) return;
      try { await api('POST', `leads/${id}/notas`, { texto: t }); await carregarFunil(); abrirFicha(id); } catch (err) { toast(err.message); }
    });
    $('#f-apagar')?.addEventListener('click', async () => {
      if (!confirm('Apagar este lead e as notas dele?')) return;
      try { await api('DELETE', `leads/${id}`); dlg.close(); toast('Lead apagado.'); carregarFunil(); } catch (e) { toast(e.message); }
    });
    if (!dlg.open) dlg.showModal();
  }
  // tocar fora da folha fecha
  $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  $('#novo-lead').addEventListener('click', () => { $('#form-novo').reset(); $('#dlg-novo').showModal(); });
  $('#form-novo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('POST', 'leads', { nome: f.get('nome'), escritorio: f.get('escritorio'), whatsapp: f.get('whatsapp'), etapa: etapaSel === 'cliente' || etapaSel === 'perdido' ? 'novo' : etapaSel });
      $('#dlg-novo').close(); toast('Lead criado.'); carregarFunil();
    } catch (err) { toast(err.message); }
  });

  // ---------- testes grátis ----------
  let filtroT = 'todos';
  let leadsTeste = [];
  async function carregarTestes() {
    const [r, cfg] = await Promise.all([api('GET', 'leads'), api('GET', 'config')]);
    const fx = $('#testes-config');
    fx.classList.toggle('desligado', !cfg.config.teste_gratis);
    fx.innerHTML = `<span>${cfg.config.teste_gratis ? `Teste grátis <b>aberto</b> · ${cfg.config.teste_dias} dias` : 'Teste grátis <b>fechado</b>: as páginas não criam teste novo'}</span>
      <button class="botao pequeno" type="button" data-ir="ajustes">Mudar</button>`;
    leads = r.leads;
    leadsTeste = r.leads.filter((l) => l.origem === 'a' || l.origem === 'b').sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em));
    desenharTestes();
  }
  function desenharTestes() {
    const f = filtroT;
    const lista = leadsTeste.filter((l) => f === 'todos' || l.origem === f || l.situacao === f || (f === 'pendente' && l.situacao === 'nao_confirmou'));
    $('#lista-testes').innerHTML = lista.length ? lista.map((l) => {
      const wa = waLink(l);
      return `<li class="item"><div class="item-cab"><div><div class="item-nome">${esc(l.nome || 'Sem nome')}</div>
        <div class="item-sub">${esc(l.escritorio || l.conta_nome || '')}${l.escritorio || l.conta_nome ? ' · ' : ''}<span class="mono">${esc(l.whatsapp_fmt || '')}</span></div></div>
        <span class="item-sub nowrap">${dataBR(l.criado_em)}</span></div>
        <div class="item-selos">${selosLead(l)}<span class="selo-s">${esc(nomeEtapa[l.etapa])}</span></div>
        <div class="acoes">${wa ? `<a class="wa-mini" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<button class="botao pequeno" data-ficha="${l.id}">Abrir no funil</button></div></li>`;
    }).join('') : '<li class="vazio">Nenhum teste aqui ainda.</li>';
  }
  $('#filtros-testes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    filtroT = b.dataset.f;
    $$('#filtros-testes .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    desenharTestes();
  });
  $('#testes-config').addEventListener('click', (e) => { if (e.target.closest('[data-ir]')) irPara('ajustes'); });
  $('#lista-testes').addEventListener('click', (e) => { const b = e.target.closest('[data-ficha]'); if (b) abrirFicha(Number(b.dataset.ficha)); });

  // ---------- escritórios ----------
  let escs = [];
  async function carregarEscritorios() {
    escs = (await api('GET', 'escritorios')).escritorios;
    desenharEsc();
  }
  function seloEsc(e) {
    if (e.situacao === 'suspenso') return '<span class="selo-s suspenso">Suspenso</span>';
    if (e.situacao === 'cliente') return '<span class="selo-s cliente">Pagante</span>';
    if (e.situacao === 'vencido') return '<span class="selo-s vencido">Teste vencido</span>';
    return `<span class="selo-s ${e.dias <= 3 ? 'vencendo' : 'teste'}">Teste: ${e.dias} dia${e.dias === 1 ? '' : 's'}</span>`;
  }
  function desenharEsc() {
    const q = $('#busca-esc').value.trim().toLowerCase();
    const qd = q.replace(/\D/g, '');
    const lista = q ? escs.filter((e) => [e.nome, e.dono_nome, e.dono_email].some((v) => String(v || '').toLowerCase().includes(q)) || (qd.length >= 3 && String(e.dono_whatsapp || '').includes(qd))) : escs;
    $('#lista-esc').innerHTML = lista.length ? lista.map((e) => `<li class="item">
      <div class="item-cab"><div><button class="item-nome link-nome" type="button" data-ficha-esc="${e.id}">${esc(e.nome)}</button>
        <div class="item-sub">${esc(e.dono_nome || 'sem dono')}${e.dono_whatsapp_fmt ? ` · <span class="mono">${esc(e.dono_whatsapp_fmt)}</span>` : e.dono_email ? ` · ${esc(e.dono_email)}` : ''}</div></div>
        <span class="item-sub mono">#${e.id}</span></div>
      <div class="item-selos">${seloEsc(e)}${e.plano_nome ? `<span class="selo-s">${esc(e.plano_nome)}${e.valor_mensal ? ` · ${reais(e.valor_mensal)}` : ''}</span>` : ''}${e.origem === 'a' || e.origem === 'b' ? `<span class="selo-s ${e.origem}">Página ${e.origem.toUpperCase()}</span>` : ''}<span class="selo-s data">Entrou ${dataBR(e.criado_em)}</span></div>
      <div class="numeros"><div><b>${e.processos ?? '–'}</b><span>processos</span></div><div><b>${e.clientes ?? '–'}</b><span>clientes</span></div><div><b>${e.usuarios}</b><span>usuários</span></div></div>
      <div class="item-sub">Último acesso: ${quando(e.ultimo_acesso)}</div>
      <div class="acoes">
        <button class="botao pequeno primario" data-ficha-esc="${e.id}">Abrir ficha</button>
        ${e.situacao !== 'cliente' && e.situacao !== 'suspenso' ? `<button class="botao pequeno" data-acao="estender" data-id="${e.id}">+7 dias de teste</button><button class="botao pequeno" data-acao="cliente" data-id="${e.id}">Virou cliente</button>` : ''}
        ${e.situacao === 'cliente' ? `<button class="botao pequeno" data-acao="voltar_teste" data-id="${e.id}">Voltar para teste</button>` : ''}
        ${e.situacao === 'suspenso' ? `<button class="botao pequeno" data-acao="reativar" data-id="${e.id}">Reativar</button>` : `<button class="botao pequeno perigo" data-acao="suspender" data-id="${e.id}">Suspender</button>`}
        ${e.dono_whatsapp ? `<a class="wa-mini" href="https://wa.me/${esc(e.dono_whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div></li>`).join('') : '<li class="vazio">Nenhum escritório.</li>';
  }
  $('#busca-esc').addEventListener('input', desenharEsc);
  const PERGUNTA = {
    estender: (n) => `Dar mais 7 dias de teste para ${n}?`,
    cliente: (n) => `Marcar ${n} como cliente pagante? O teste deixa de vencer.`,
    voltar_teste: (n) => `Voltar ${n} para teste (7 dias)?`,
    suspender: (n) => `Suspender ${n}? Ninguém do escritório consegue entrar até você reativar.`,
    reativar: (n) => `Reativar ${n}?`,
  };
  $('#lista-esc').addEventListener('click', async (ev) => {
    const f = ev.target.closest('[data-ficha-esc]'); if (f) return abrirFichaEsc(Number(f.dataset.fichaEsc));
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const e = escs.find((x) => x.id === Number(b.dataset.id));
    if (!confirm(PERGUNTA[b.dataset.acao](e?.nome || 'este escritório'))) return;
    b.disabled = true;
    try { await api('POST', `escritorios/${b.dataset.id}/acao`, { acao: b.dataset.acao, dias: 7 }); toast('Feito.'); await carregarEscritorios(); } catch (err) { toast(err.message); b.disabled = false; }
  });


  // ---------- registro (log) ----------
  const ACOES = {
    'escritorio.editar': 'Editou o escritório', 'escritorio.estender': 'Deu mais dias de teste', 'escritorio.cliente': 'Marcou como cliente pagante',
    'escritorio.voltar_teste': 'Voltou para teste', 'escritorio.suspender': 'Suspendeu o escritório', 'escritorio.reativar': 'Reativou o escritório',
    'escritorio.entrar_como': 'Entrou no escritório como', 'usuario.editar': 'Editou um usuário', 'usuario.encerrar_sessoes': 'Encerrou as sessões de um usuário',
    'ajustes.editar': 'Mudou os ajustes avançados', 'lead.editar': 'Editou um lead', 'lead.criar': 'Criou um lead', 'lead.apagar': 'Apagou um lead',
    'lead.nota': 'Escreveu nota num lead', 'plano.criar': 'Criou um plano', 'plano.editar': 'Editou um plano', 'plano.apagar': 'Apagou um plano',
    'config.editar': 'Mudou os ajustes da plataforma',
  };
  const CAMPOS = {
    nome: 'Nome', ativo: 'Ativo', teste_ate: 'Teste até', plano_id: 'Plano', valor_mensal: 'Valor mensal', nota_admin: 'Nota interna', email: 'E-mail',
    papel: 'Papel', oab: 'OAB', telefone: 'Telefone', whatsapp: 'WhatsApp', etapa: 'Etapa', escritorio: 'Escritório', proximo_contato: 'Próximo contato',
    motivo_perda: 'Motivo da perda', preco_mensal: 'Preço', limite_usuarios: 'Máx. usuários', limite_processos: 'Máx. processos', descricao: 'Descrição',
    ordem: 'Ordem', teste_gratis: 'Teste grátis aberto', teste_dias: 'Dias de teste', cadastro_aberto: 'Cadastro aberto', sessoes_encerradas: 'Sessões encerradas',
    usuario: 'Usuário', texto: 'Texto',
  };
  const PAPEIS = [['dono', 'Responsável'], ['advogado', 'Advogado(a)'], ['estagiario', 'Estagiário(a)'], ['secretaria', 'Secretaria']];
  const nomePapel = Object.fromEntries(PAPEIS);
  function valorReg(k, v) {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'sim' : 'não';
    if (k === 'teste_ate') return new Date(v).toLocaleDateString('pt-BR');
    if (k === 'etapa') return nomeEtapa[v] || v;
    if (k === 'papel') return nomePapel[v] || v;
    if (k === 'plano_id') return planosCache.find((p) => p.id === v)?.nome || `plano #${v}`;
    if (k === 'valor_mensal' || k === 'preco_mensal') return reais(v);
    if (typeof v === 'object') { const j = JSON.stringify(v); return j.length > 80 ? `${j.slice(0, 80)}…` : j; }
    const t = String(v); return t.length > 120 ? `${t.slice(0, 120)}…` : t;
  }
  function itemRegistro(r, comConta = true) {
    const a = r.antes || {}; const d = r.depois || {};
    let linhas;
    if (r.acao === 'ajustes.editar') {
      const ch = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(d[k]));
      linhas = ch.slice(0, 8).map((k) => `<li><b>${esc(k)}</b>: <s>${esc(valorReg(k, a[k]))}</s> → ${esc(valorReg(k, d[k]))}</li>`);
    } else {
      linhas = [...new Set([...Object.keys(d), ...Object.keys(a)])].map((k) => (k in a && k in d
        ? `<li><b>${esc(CAMPOS[k] || k)}</b>: <s>${esc(valorReg(k, a[k]))}</s> → ${esc(valorReg(k, d[k]))}</li>`
        : `<li><b>${esc(CAMPOS[k] || k)}</b>: ${esc(valorReg(k, k in d ? d[k] : a[k]))}</li>`));
    }
    const quem = comConta && r.conta_nome ? ` <span class="alvo">· ${esc(r.conta_nome)}</span>` : '';
    return `<li><time>${new Date(r.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${r.admin ? ` · ${esc(r.admin)}` : ''}</time>
      <b>${esc(ACOES[r.acao] || r.acao)}</b>${quem}${linhas.length ? `<ul class="mudancas">${linhas.join('')}</ul>` : ''}</li>`;
  }

  // ---------- planos ----------
  let planosCache = [];
  let planosCarregados = false;
  async function garantirPlanos(forcar = false) {
    if (planosCarregados && !forcar) return planosCache;
    planosCache = (await api('GET', 'planos')).planos; planosCarregados = true;
    return planosCache;
  }

  // ---------- ficha do escritório ----------
  const situacaoTxt = (c) => ({ cliente: 'Pagante', suspenso: 'Suspenso', vencido: 'Teste vencido', teste: `Em teste · ${c.dias} dia${c.dias === 1 ? '' : 's'}` }[c.situacao] || c.situacao);
  const limite = (n, max) => (max ? `<span class="limite ${n > max ? 'estourou' : ''}">de ${max}</span>` : '');
  async function abrirFichaEsc(id) {
    const dlg = $('#ficha-escritorio');
    let f;
    try { [f] = await Promise.all([api('GET', `escritorios/${id}`), garantirPlanos()]); } catch (e) { return toast(e.message); }
    const c = f.conta;
    const pl = f.planos.find((p) => p.id === c.plano_id);
    const ativos = f.usuarios.filter((u) => u.ativo).length;
    const dono = f.usuarios.find((u) => u.papel === 'dono' && u.whatsapp);
    $('#fe-sobre').textContent = `#${c.id} · ${situacaoTxt(c)}`;
    $('#fe-nome').textContent = c.nome;
    const testeAte = c.teste_ate ? new Date(c.teste_ate).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : '';
    $('#fe-corpo').innerHTML = `
      <div class="linha-acoes">
        <button class="botao primario" type="button" id="fe-entrar">Entrar no escritório</button>
        ${dono ? `<a class="botao wa" href="https://wa.me/${esc(dono.whatsapp)}" target="_blank" rel="noopener">WhatsApp do responsável</a>` : ''}
        ${f.lead ? `<button class="botao" type="button" id="fe-lead">Ver no funil</button>` : ''}
      </div>
      <div class="numeros quatro">
        <div><b>${f.numeros.processos}</b><span>processos</span>${limite(f.numeros.processos, pl?.limite_processos)}</div>
        <div><b>${f.numeros.clientes}</b><span>clientes</span></div>
        <div><b>${f.numeros.prazos}</b><span>prazos</span></div>
        <div><b>${ativos}</b><span>usuários</span>${limite(ativos, pl?.limite_usuarios)}</div>
      </div>

      <form class="secao-ficha form" id="fe-dados">
        <h3>Dados e cobrança</h3>
        <label class="campo"><span class="rotulo">Nome do escritório</span><input name="nome" required maxlength="120" value="${esc(c.nome)}"></label>
        <div class="dupla">
          <label class="campo"><span class="rotulo">Plano</span><select name="plano_id"><option value="">Sem plano</option>${f.planos.map((p) => `<option value="${p.id}" ${p.id === c.plano_id ? 'selected' : ''}>${esc(p.nome)}${p.ativo ? '' : ' (fora de venda)'}</option>`).join('')}</select></label>
          <label class="campo"><span class="rotulo">Valor (R$/mês)</span><input name="valor_mensal" inputmode="decimal" placeholder="${pl ? `do plano: ${pl.preco_mensal}` : 'ex.: 197'}" value="${c.valor_mensal ?? ''}"></label>
        </div>
        <div class="dupla">
          <label class="campo"><span class="rotulo">Teste até</span><input name="teste_ate" type="date" value="${esc(testeAte)}"></label>
          <div class="campo"><span class="rotulo">&nbsp;</span><button class="botao" type="button" id="fe-pagante">${c.teste_ate ? 'Virou pagante' : 'Já é pagante'}</button></div>
        </div>
        <p class="mudo">Data vazia = cliente pagante (o teste não vence).</p>
        <label class="troca"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}><span><b>Escritório ativo</b><small>Desligado, ninguém do escritório entra e quem estiver dentro sai na hora.</small></span></label>
        <label class="campo"><span class="rotulo">Nota interna (só você vê)</span><textarea name="nota_admin" maxlength="2000" placeholder="Combinados, forma de pagamento, contato do financeiro…">${esc(c.nota_admin || '')}</textarea></label>
        <button class="botao primario" type="submit">Salvar dados</button>
      </form>

      <div class="secao-ficha">
        <h3>Usuários (${f.usuarios.length})</h3>
        ${f.usuarios.map((u) => `<details class="usuario" data-uid="${u.id}">
          <summary><div><div class="u-nome">${esc(u.nome)}</div><div class="u-sub">${esc(nomePapel[u.papel] || u.papel)}${u.ativo ? '' : ' · desativado'} · ${u.ultimo_acesso ? `entrou ${quando(u.ultimo_acesso)}` : 'nunca entrou'}${u.sessoes ? ` · ${u.sessoes} sessão(ões) aberta(s)` : ''}</div></div></summary>
          <form class="form" data-form-u="${u.id}">
            <div class="dupla">
              <label class="campo"><span class="rotulo">Nome</span><input name="nome" required maxlength="120" value="${esc(u.nome)}"></label>
              <label class="campo"><span class="rotulo">Papel</span><select name="papel">${PAPEIS.map(([k, r]) => `<option value="${k}" ${k === u.papel ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
            </div>
            <label class="campo"><span class="rotulo">E-mail${u.email_ficticio ? ' (criado pelo WhatsApp)' : ''}</span><input name="email" type="email" maxlength="200" value="${esc(u.email)}"></label>
            <div class="dupla">
              <label class="campo"><span class="rotulo">WhatsApp</span><input name="whatsapp" type="tel" inputmode="tel" value="${esc(u.whatsapp || '')}"></label>
              <label class="campo"><span class="rotulo">Telefone</span><input name="telefone" type="tel" maxlength="30" value="${esc(u.telefone || '')}"></label>
            </div>
            <label class="campo"><span class="rotulo">OAB</span><input name="oab" maxlength="30" value="${esc(u.oab || '')}"></label>
            <label class="troca"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}><span><b>Usuário ativo</b><small>Desligado, a pessoa não entra mais.</small></span></label>
            <div class="linha-acoes">
              <button class="botao primario pequeno" type="submit">Salvar</button>
              <button class="botao pequeno" type="button" data-sessoes="${u.id}" ${u.sessoes ? '' : 'disabled'}>Encerrar sessões</button>
              <button class="botao pequeno" type="button" data-entrar-u="${u.id}" ${u.ativo && c.ativo ? '' : 'disabled'}>Entrar como ${esc(primeiro(u.nome))}</button>
            </div>
          </form></details>`).join('')}
      </div>

      <details class="secao-ficha avancado">
        <summary>Ajustes avançados do escritório (JSON)</summary>
        <p class="mudo">Tudo o que o escritório configurou nos Ajustes dele (WhatsApp, IA, modelos, horários…). Mexa com cuidado: fica registrado com o antes e o depois.</p>
        <textarea class="json" id="fe-json" spellcheck="false" autocapitalize="off">${esc(JSON.stringify(f.ajustes, null, 2))}</textarea>
        <button class="botao" type="button" id="fe-salvar-json">Salvar ajustes avançados</button>
      </details>

      <div class="secao-ficha">
        <h3>Registro deste escritório</h3>
        ${f.registro.length ? `<ul class="registro">${f.registro.map((r) => itemRegistro(r, false)).join('')}</ul>` : '<p class="mudo">Nada mudado pelo painel ainda.</p>'}
      </div>`;

    const recarregar = async (msg) => { toast(msg); await abrirFichaEsc(id); if (abaAtual === 'escritorios') carregarEscritorios().catch(() => {}); };
    $('#fe-dados').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = new FormData(ev.target);
      const corpo = { nome: d.get('nome'), plano_id: d.get('plano_id') || null, valor_mensal: d.get('valor_mensal'), ativo: d.get('ativo') === 'on', nota_admin: d.get('nota_admin') };
      // a data só vai se mudou (senão cada salvamento empurraria o fim do teste para o fim do dia)
      if ((d.get('teste_ate') || '') !== testeAte) corpo.teste_ate = d.get('teste_ate') || null;
      if (c.ativo && !corpo.ativo && !confirm(`Desativar ${c.nome}? Ninguém do escritório consegue entrar até você ligar de novo.`)) return;
      try { const r = await api('PATCH', `escritorios/${id}`, corpo); await recarregar(r.mudou ? 'Salvo e registrado.' : 'Nada mudou.'); } catch (e) { toast(e.message); }
    });
    $('#fe-pagante').addEventListener('click', () => { $('#fe-dados [name=teste_ate]').value = ''; toast('Data limpa. Toque em Salvar dados.'); });
    $$('[data-form-u]', dlg).forEach((form) => form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = new FormData(form);
      const corpo = { nome: d.get('nome'), papel: d.get('papel'), email: d.get('email'), whatsapp: d.get('whatsapp') || null,
        telefone: d.get('telefone'), oab: d.get('oab'), ativo: d.get('ativo') === 'on' };
      try { const r = await api('PATCH', `escritorios/${id}/usuarios/${form.dataset.formU}`, corpo); await recarregar(r.mudou ? 'Usuário salvo e registrado.' : 'Nada mudou.'); } catch (e) { toast(e.message); }
    }));
    $$('[data-sessoes]', dlg).forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api('DELETE', `escritorios/${id}/usuarios/${b.dataset.sessoes}/sessoes`); await recarregar(`${r.encerradas} sessão(ões) encerrada(s).`); } catch (e) { toast(e.message); }
    }));
    const entrar = async (uid) => {
      const u = uid ? f.usuarios.find((x) => x.id === uid) : null;
      if (!confirm(`Entrar no Rito do escritório ${c.nome}${u ? ` como ${u.nome}` : ' como o responsável'}?\n\nAbre numa aba nova, fica no registro e troca o login do Rito deste navegador (se você tiver um).`)) return;
      const aba = window.open('about:blank', '_blank');
      try { await api('POST', `escritorios/${id}/entrar`, uid ? { usuario_id: uid } : {}); if (aba) aba.location.href = '/'; else location.href = '/'; } catch (e) { aba?.close(); toast(e.message); }
    };
    $('#fe-entrar').addEventListener('click', () => entrar(null));
    $$('[data-entrar-u]', dlg).forEach((b) => b.addEventListener('click', () => entrar(Number(b.dataset.entrarU))));
    $('#fe-lead')?.addEventListener('click', () => { dlg.close(); abrirFicha(f.lead.id); });
    $('#fe-salvar-json').addEventListener('click', async () => {
      let dados;
      try { dados = JSON.parse($('#fe-json').value); } catch { return toast('O JSON está com erro de digitação.'); }
      if (!confirm('Salvar os ajustes avançados deste escritório?')) return;
      try { await api('PUT', `escritorios/${id}/ajustes`, { dados }); await recarregar('Ajustes salvos e registrados.'); } catch (e) { toast(e.message); }
    });
    if (!dlg.open) dlg.showModal();
  }

  // ---------- aba ajustes ----------
  async function carregarAjustes() {
    const [, cfg, reg] = await Promise.all([garantirPlanos(true), api('GET', 'config'), api('GET', 'registro')]);
    desenharPlanos();
    const fc = $('#form-config');
    fc.teste_gratis.checked = cfg.config.teste_gratis; fc.teste_dias.value = cfg.config.teste_dias; fc.cadastro_aberto.checked = cfg.config.cadastro_aberto;
    $('#registro-qtd').textContent = reg.registro.length ? `${reg.registro.length} mudança${reg.registro.length === 1 ? '' : 's'}` : '';
    $('#lista-registro').innerHTML = reg.registro.length ? reg.registro.map((r) => itemRegistro(r)).join('') : '<li class="mudo">Nada mudado pelo painel ainda.</li>';
  }
  function desenharPlanos() {
    $('#lista-planos').innerHTML = planosCache.length ? planosCache.map((p) => `<li class="item plano-item">
      <div class="item-cab"><div><button class="item-nome link-nome" type="button" data-plano="${p.id}">${esc(p.nome)}</button>
        <div class="item-sub">${p.limite_usuarios ? `até ${p.limite_usuarios} usuários` : 'usuários sem limite'} · ${p.limite_processos ? `até ${p.limite_processos} processos` : 'processos sem limite'}</div></div>
        <span class="preco">${reais(p.preco_mensal)}/mês</span></div>
      ${p.descricao ? `<div class="item-sub">${esc(p.descricao)}</div>` : ''}
      <div class="item-selos">${p.ativo ? '<span class="selo-s cliente">À venda</span>' : '<span class="selo-s">Fora de venda</span>'}<span class="selo-s">${p.escritorios} escritório${p.escritorios === 1 ? '' : 's'}</span></div>
      <div class="acoes"><button class="botao pequeno" data-plano="${p.id}">Editar</button></div></li>`).join('')
      : '<li class="vazio">Nenhum plano ainda. Crie o primeiro para usar nos escritórios e no funil.</li>';
  }
  let planoEditando = null;
  function abrirPlano(p) {
    planoEditando = p ? p.id : null;
    const fp = $('#form-plano'); fp.reset();
    $('#plano-titulo').textContent = p ? `Plano ${p.nome}` : 'Novo plano';
    if (p) {
      fp.nome.value = p.nome; fp.preco_mensal.value = p.preco_mensal; fp.limite_usuarios.value = p.limite_usuarios ?? '';
      fp.limite_processos.value = p.limite_processos ?? ''; fp.descricao.value = p.descricao || ''; fp.ordem.value = p.ordem; fp.ativo.checked = p.ativo;
    }
    $('#apagar-plano').hidden = !p || p.escritorios > 0;
    $('#dlg-plano').showModal();
  }
  $('#novo-plano').addEventListener('click', () => abrirPlano(null));
  $('#lista-planos').addEventListener('click', (e) => { const b = e.target.closest('[data-plano]'); if (b) abrirPlano(planosCache.find((p) => p.id === Number(b.dataset.plano))); });
  $('#form-plano').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const corpo = { nome: f.get('nome'), preco_mensal: f.get('preco_mensal'), limite_usuarios: f.get('limite_usuarios') || null,
      limite_processos: f.get('limite_processos') || null, descricao: f.get('descricao'), ordem: f.get('ordem') || 0, ativo: f.get('ativo') === 'on' };
    try {
      await api(planoEditando ? 'PATCH' : 'POST', planoEditando ? `planos/${planoEditando}` : 'planos', corpo);
      $('#dlg-plano').close(); toast('Plano salvo e registrado.'); carregarAjustes();
    } catch (err) { toast(err.message); }
  });
  $('#apagar-plano').addEventListener('click', async () => {
    if (!planoEditando || !confirm('Apagar este plano?')) return;
    try { await api('DELETE', `planos/${planoEditando}`); $('#dlg-plano').close(); toast('Plano apagado.'); carregarAjustes(); } catch (err) { toast(err.message); }
  });
  $('#form-config').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fc = e.target;
    const corpo = { teste_gratis: fc.teste_gratis.checked, teste_dias: Number(fc.teste_dias.value), cadastro_aberto: fc.cadastro_aberto.checked };
    if (corpo.cadastro_aberto && !confirm('Abrir o cadastro com e-mail e senha? Qualquer pessoa vai poder criar um escritório sem passar pelo WhatsApp.')) return;
    try { const r = await api('PATCH', 'config', corpo); toast(r.mudou ? 'Ajustes salvos. Já valem agora.' : 'Nada mudou.'); carregarAjustes(); } catch (err) { toast(err.message); }
  });

  // ---------- início ----------
  async function iniciar() {
    try { await api('GET', 'eu'); } catch { return; }
    $('#tela-entrar').hidden = true; $('#tela-app').hidden = false; erroEntrar();
    const h = location.hash.slice(1);
    irPara(['visao', 'funil', 'testes', 'escritorios', 'ajustes'].includes(h) ? h : 'visao');
  }
  // volta para o app (iPhone deixa a aba no fundo enquanto a pessoa está no WhatsApp): recarrega a seção
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#tela-app').hidden) carregar(abaAtual); });
  iniciar();
})();
