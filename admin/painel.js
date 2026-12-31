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
  // painel aberto há tempos e saiu versão nova: avisa com um botão para recarregar (não recarrega sozinho para não perder o que está digitado)
  let versaoPainel = null;
  function avisarVersaoNova() {
    if ($('#versao-nova')) return;
    const b = document.createElement('button');
    b.id = 'versao-nova'; b.type = 'button'; b.className = 'versao-nova';
    b.textContent = 'Saiu uma versão nova do painel. Toque para atualizar.';
    b.addEventListener('click', () => location.reload());
    document.body.appendChild(b);
  }
  async function api(metodo, caminho, corpo) {
    const res = await fetch(`/api/admin/${caminho}`, {
      method: metodo,
      headers: corpo !== undefined || metodo !== 'GET' ? { 'Content-Type': 'application/json' } : {},
      body: corpo !== undefined ? JSON.stringify(corpo) : metodo !== 'GET' ? '{}' : undefined,
      credentials: 'same-origin',
    });
    const versao = res.headers.get('X-Rito-Versao');
    if (versao) { if (!versaoPainel) versaoPainel = versao; else if (versao !== versaoPainel) avisarVersaoNova(); }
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
      else if (aba === 'cobranca') await carregarCobranca();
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
      kpi('Mensalidades atrasadas', reais(r.cobrancas.valor_atrasado), `${r.cobrancas.atrasadas} cobrança${r.cobrancas.atrasadas === 1 ? '' : 's'} · ${reais(r.cobrancas.a_receber)} em aberto`, r.cobrancas.atrasadas ? 'alerta' : ''),
      kpi('Escritórios parados', e.parados, `ninguém entra há ${r.config.dias_parado}+ dias`, e.parados ? 'alerta' : ''),
      kpi('Testes vencidos', e.vencidos, 'sem contratar'),
      kpi('Suspensos', e.suspensos, ''),
    ].join('');
    carregarAvisos().catch((err) => toast(err.message));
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
    if (e.situacao === 'suspenso') return `<span class="selo-s suspenso">Suspenso${e.suspenso_por === 'cobranca' ? ' por atraso' : ''}</span>`;
    if (e.situacao === 'cliente') return '<span class="selo-s cliente">Pagante</span>';
    if (e.situacao === 'vencido') return '<span class="selo-s vencido">Teste vencido</span>';
    return `<span class="selo-s ${e.dias <= 3 ? 'vencendo' : 'teste'}">Teste: ${e.dias} dia${e.dias === 1 ? '' : 's'}</span>`;
  }
  function desenharEsc() {
    const q = $('#busca-esc').value.trim().toLowerCase();
    const qd = q.replace(/\D/g, '');
    const porFiltro = escs.filter((e) => filtroE === 'todos' || (filtroE === 'parado' ? e.parado : e.situacao === filtroE));
    const lista = q ? porFiltro.filter((e) => [e.nome, e.dono_nome, e.dono_email].some((v) => String(v || '').toLowerCase().includes(q)) || (qd.length >= 3 && String(e.dono_whatsapp || '').includes(qd))) : porFiltro;
    $('#lista-esc').innerHTML = lista.length ? lista.map((e) => `<li class="item clicavel" data-esc="${e.id}">
      <div class="item-cab"><div><button class="item-nome link-nome" type="button" data-ficha-esc="${e.id}">${esc(e.nome)}</button>
        <div class="item-sub">${esc(e.dono_nome || 'sem dono')}${e.dono_whatsapp_fmt ? ` · <span class="mono">${esc(e.dono_whatsapp_fmt)}</span>` : e.dono_email ? ` · ${esc(e.dono_email)}` : ''}</div></div>
        <span class="item-sub mono">#${e.id}</span></div>
      <div class="item-selos">${seloEsc(e)}${e.parado ? '<span class="selo-s vencendo">Parado</span>' : ''}${e.cobrancas_atrasadas ? `<span class="selo-s atrasado">${e.cobrancas_atrasadas} mensalidade${e.cobrancas_atrasadas === 1 ? '' : 's'} atrasada${e.cobrancas_atrasadas === 1 ? '' : 's'}</span>` : ''}${e.plano_nome ? `<span class="selo-s">${esc(e.plano_nome)}${e.valor_mensal ? ` · ${reais(e.valor_mensal)}` : ''}</span>` : ''}${e.origem === 'a' || e.origem === 'b' ? `<span class="selo-s ${e.origem}">Página ${e.origem.toUpperCase()}</span>` : ''}<span class="selo-s data">Entrou ${dataBR(e.criado_em)}</span></div>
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
  let filtroE = 'todos';
  $('#filtros-esc').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    filtroE = b.dataset.f;
    $$('#filtros-esc .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    desenharEsc();
  });
  const PERGUNTA = {
    estender: (n) => `Dar mais 7 dias de teste para ${n}?`,
    cliente: (n) => `Marcar ${n} como cliente pagante? O teste deixa de vencer.`,
    voltar_teste: (n) => `Voltar ${n} para teste (7 dias)?`,
    suspender: (n) => `Suspender ${n}? Ninguém do escritório consegue entrar até você reativar.`,
    reativar: (n) => `Reativar ${n}?`,
  };
  $('#lista-esc').addEventListener('click', async (ev) => {
    const f = ev.target.closest('[data-ficha-esc]'); if (f) return abrirFichaEsc(Number(f.dataset.fichaEsc));
    const b = ev.target.closest('[data-acao]');
    // tocar em qualquer parte do card (fora dos botões e links) abre a ficha
    if (!b) { const card = ev.target.closest('.item[data-esc]'); if (card && !ev.target.closest('a, button')) abrirFichaEsc(Number(card.dataset.esc)); return; }
    const e = escs.find((x) => x.id === Number(b.dataset.id));
    if (!confirm(PERGUNTA[b.dataset.acao](e?.nome || 'este escritório'))) return;
    b.disabled = true;
    try { await api('POST', `escritorios/${b.dataset.id}/acao`, { acao: b.dataset.acao, dias: 7 }); toast('Feito.'); await carregarEscritorios(); } catch (err) { toast(err.message); b.disabled = false; }
  });


  // ---------- módulos ----------
  let modulosCache = [];
  let fichaAtual = null;

  // ---------- mensagens prontas do WhatsApp ----------
  let pixCache = null;
  const linhaPix = () => (pixCache?.chave ? ` Pix: ${pixCache.chave}${pixCache.nome ? ` (${pixCache.nome})` : ''}.` : '');
  // com link de pagamento (Asaas ou Stripe), o link vai no lugar do Pix
  const comoPagar = (a) => (a.link ? ` Para pagar: ${a.link}` : linhaPix());
  let pagamentoCfg = null;
  const mesBR = (ref) => { const [a, m] = String(ref).split('-'); return `${m}/${a}`; };
  const reais2 = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataLonga = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : '');
  const linkWa = (numero, texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
  function mensagem(a) {
    const p = primeiro(a.pessoa);
    const oi = p ? `Olá, ${p}! Aqui é do Rito.` : 'Olá! Aqui é do Rito.';
    if (a.tipo === 'teste_vencendo') return `${oi} Seu teste grátis${a.escritorio ? ` do ${a.escritorio}` : ''} termina em ${a.dias} dia${a.dias === 1 ? '' : 's'}. Quer ajuda para escolher o plano e continuar sem perder nada do que já cadastrou?`;
    if (a.tipo === 'teste_vencido') return `${oi} Seu teste grátis terminou, mas tudo o que você cadastrou continua guardado. Quer continuar usando? Eu libero agora.`;
    if (a.tipo === 'parado') return `${oi} Vi que faz alguns dias que ninguém${a.escritorio ? ` do ${a.escritorio}` : ''} entra no Rito. Ficou alguma dúvida? Posso te mostrar em 10 minutos como tirar mais proveito.`;
    if (a.tipo === 'cobranca_atrasada') return `${oi} A mensalidade de ${mesBR(a.referencia)} (${reais2(a.valor)}) venceu em ${dataLonga(a.vencimento)}.${comoPagar(a)} Se já pagou, me mande o comprovante, por favor.`;
    return `${oi} Lembrete da mensalidade de ${mesBR(a.referencia)}: ${reais2(a.valor)}, vence em ${dataLonga(a.vencimento)}.${comoPagar(a)} Obrigado!`;
  }

  // ---------- avisar hoje ----------
  const TITULO_AVISO = { teste_vencendo: 'Teste acabando', teste_vencido: 'Teste acabou', parado: 'Parado', cobranca: 'Mensalidade vencendo', cobranca_atrasada: 'Mensalidade atrasada' };
  let avisosCache = [];
  async function carregarAvisos() {
    const r = await api('GET', 'avisos');
    avisosCache = r.avisos; pixCache = r.pix;
    const recente = (a) => a.avisado_em && Date.now() - new Date(a.avisado_em) < 86400000;
    $('#avisos-qtd').textContent = r.avisos.length ? `${r.avisos.filter((a) => !recente(a)).length} para avisar` : '';
    $('#lista-avisos').innerHTML = r.avisos.length ? r.avisos.map((a, i) => `<li class="item ${recente(a) ? 'avisado' : ''}">
      <div class="item-cab"><div><button class="item-nome link-nome" type="button" data-ficha-esc="${a.conta_id}">${esc(a.escritorio)}</button>
        <div class="item-sub">${esc(a.pessoa || '')}${a.whatsapp_fmt ? ` · <span class="mono">${esc(a.whatsapp_fmt)}</span>` : ''}</div></div></div>
      <div class="item-selos"><span class="selo-s ${a.tipo === 'cobranca_atrasada' ? 'atrasado' : a.tipo === 'parado' || a.tipo === 'teste_vencido' ? 'vencido' : 'vencendo'}">${TITULO_AVISO[a.tipo]}</span>
        ${a.tipo.startsWith('cobranca') ? `<span class="selo-s">${reais2(a.valor)} · vence ${dataBR(a.vencimento)}</span>` : ''}
        ${a.tipo === 'teste_vencendo' ? `<span class="selo-s">${a.dias} dia${a.dias === 1 ? '' : 's'}</span>` : ''}
        ${a.tipo === 'parado' ? `<span class="selo-s">último acesso ${quando(a.ultimo_acesso)}</span>` : ''}
        ${a.avisado_em ? `<span class="selo-s cliente">Avisado ${quando(a.avisado_em)}</span>` : ''}</div>
      <div class="acoes">${a.whatsapp ? `<a class="botao wa pequeno" href="${esc(linkWa(a.whatsapp, mensagem(a)))}" target="_blank" rel="noopener" data-avisar="${i}">WhatsApp com mensagem pronta</a>` : '<span class="mudo">sem WhatsApp do responsável</span>'}</div></li>`).join('')
      : '<li class="vazio">Ninguém para avisar hoje.</li>';
  }
  $('#lista-avisos').addEventListener('click', async (e) => {
    const f = e.target.closest('[data-ficha-esc]'); if (f) return abrirFichaEsc(Number(f.dataset.fichaEsc));
    const b = e.target.closest('[data-avisar]'); if (!b) return;
    const a = avisosCache[Number(b.dataset.avisar)];
    try {
      if (a.cobranca_id) await api('PATCH', `cobrancas/${a.cobranca_id}`, { avisado: true });
      else await api('POST', 'avisos/marcar', { conta_id: a.conta_id, tipo: a.tipo });
      setTimeout(() => carregarAvisos().catch(() => {}), 800);
    } catch (err) { toast(err.message); }
  });

  // ---------- cobrança ----------
  let cobCache = [];
  let filtroC = 'abertas';
  function itemCobranca(b, comNome = true) {
    const sel = b.situacao === 'pago' ? `<span class="selo-s cliente">Paga ${dataBR(b.pago_em)}${b.forma ? ` · ${esc(b.forma)}` : ''}</span>`
      : b.situacao === 'cancelado' ? '<span class="selo-s">Cancelada</span>'
        : b.atrasada ? `<span class="selo-s atrasado">Atrasada ${b.dias_atraso} dia${b.dias_atraso === 1 ? '' : 's'}</span>` : `<span class="selo-s vencendo">Vence ${dataBR(b.vencimento)}</span>`;
    const msg = b.situacao === 'pendente' && b.dono_whatsapp
      ? linkWa(b.dono_whatsapp, mensagem({ tipo: b.atrasada ? 'cobranca_atrasada' : 'cobranca', pessoa: b.dono_nome, referencia: b.referencia, valor: b.total, vencimento: b.vencimento, link: b.link_pagamento })) : null;
    return `<li class="item"><div class="item-cab"><div>${comNome ? `<button class="item-nome link-nome" type="button" data-ficha-esc="${b.conta_id}">${esc(b.conta_nome)}</button>` : `<div class="item-nome">${mesBR(b.referencia)}</div>`}
        <div class="item-sub">${comNome ? `${mesBR(b.referencia)} · ` : ''}vence ${dataLonga(b.vencimento)}${b.desconto ? ` · desconto ${reais2(b.desconto)}` : ''}</div></div>
        <span class="preco">${reais2(b.total)}</span></div>
      <div class="item-selos">${sel}${b.suspenso_por === 'cobranca' ? '<span class="selo-s suspenso">Escritório suspenso</span>' : ''}${b.avisado_em ? `<span class="selo-s">Avisado ${quando(b.avisado_em)}</span>` : ''}</div>
      <div class="acoes">${b.situacao !== 'pago' ? `<button class="botao pequeno primario" data-pagar="${b.id}">Marcar paga</button>` : `<button class="botao pequeno" data-cob="${b.id}" data-sit="pendente">Desfazer</button>`}
        ${msg ? `<a class="wa-mini" href="${esc(msg)}" target="_blank" rel="noopener" data-cob-aviso="${b.id}">Cobrar no WhatsApp</a>` : ''}
        ${b.situacao === 'pendente' && pagamentoCfg?.ativo ? (b.link_pagamento
          ? `<a class="botao pequeno" href="${esc(b.link_pagamento)}" target="_blank" rel="noopener">Abrir link</a><button class="botao pequeno" data-copiar="${esc(b.link_pagamento)}">Copiar link</button>`
          : `<button class="botao pequeno" data-link="${b.id}">Gerar link de pagamento</button>`) : ''}
        ${b.situacao === 'pendente' ? `<button class="botao pequeno perigo" data-cob="${b.id}" data-sit="cancelado">Cancelar</button>` : ''}</div>
      ${b.link_erro ? `<p class="erro-link">Link não gerado: ${esc(b.link_erro)}</p>` : ''}</li>`;
  }
  function ligarCobrancas(raiz, depois) {
    raiz.addEventListener('click', async (e) => {
      const pg = e.target.closest('[data-pagar]'); const cb = e.target.closest('[data-cob]'); const av = e.target.closest('[data-cob-aviso]');
      const lk = e.target.closest('[data-link]'); const cp = e.target.closest('[data-copiar]');
      try {
        if (cp) { await navigator.clipboard.writeText(cp.dataset.copiar); toast('Link copiado.'); return; }
        if (lk) { lk.disabled = true; await api('POST', `cobrancas/${lk.dataset.link}/link`, {}); toast('Link de pagamento criado.'); depois(); return; }
        if (pg) {
          const forma = prompt('Como pagou? (Pix, boleto, cartão, dinheiro)', 'Pix');
          if (forma === null) return;
          await api('PATCH', `cobrancas/${pg.dataset.pagar}`, { situacao: 'pago', forma }); toast('Marcada como paga.'); depois();
        } else if (cb) {
          if (cb.dataset.sit === 'cancelado' && !confirm('Cancelar esta cobrança?')) return;
          await api('PATCH', `cobrancas/${cb.dataset.cob}`, { situacao: cb.dataset.sit }); toast('Feito.'); depois();
        } else if (av) {
          await api('PATCH', `cobrancas/${av.dataset.cobAviso}`, { avisado: true }); setTimeout(depois, 800);
        }
      } catch (err) { toast(err.message); }
    });
  }
  async function carregarCobranca() {
    const [r, cp] = await Promise.all([api('GET', 'cobrancas'), api('GET', 'cupons')]);
    cobCache = r.cobrancas; pixCache = r.pix; pagamentoCfg = r.pagamento;
    const fg = $('#form-gerar'); if (!fg.referencia.value) fg.referencia.value = hoje().slice(0, 7);
    const atras = cobCache.filter((b) => b.atrasada);
    $('#cob-sub').textContent = atras.length ? `${atras.length} atrasada${atras.length === 1 ? '' : 's'}: ${reais2(atras.reduce((t, b) => t + b.total, 0))}.` : 'Mensalidade de cada escritório pagante, quem pagou e quem atrasou.';
    desenharCob();
    cuponsCache = cp.cupons;
    $('#lista-cupons').innerHTML = cuponsCache.length ? cuponsCache.map((k) => `<li class="item"><div class="item-cab"><div><button class="item-nome link-nome mono" type="button" data-cupom="${k.id}">${esc(k.codigo)}</button>
      <div class="item-sub">${k.percentual ? `${k.percentual}%` : reais2(k.valor)} de desconto${k.meses ? ` por ${k.meses} mes${k.meses === 1 ? '' : 'es'}` : ' para sempre'}${k.validade ? ` · aplicar até ${dataBR(k.validade)}` : ''}${k.descricao ? ` · ${esc(k.descricao)}` : ''}</div></div></div>
      <div class="item-selos">${k.ativo ? '<span class="selo-s cliente">Ativo</span>' : '<span class="selo-s">Desligado</span>'}<span class="selo-s">${k.escritorios} escritório${k.escritorios === 1 ? '' : 's'}</span></div>
      <div class="acoes"><button class="botao pequeno" data-cupom="${k.id}">Editar</button></div></li>`).join('') : '<li class="vazio">Nenhum cupom ainda.</li>';
  }
  function desenharCob() {
    const f = filtroC;
    const lista = cobCache.filter((b) => (f === 'todas') || (f === 'abertas' && b.situacao === 'pendente') || (f === 'atrasadas' && b.atrasada) || (f === 'pago' && b.situacao === 'pago'));
    $('#lista-cob').innerHTML = lista.length ? lista.map((b) => itemCobranca(b)).join('') : '<li class="vazio">Nada aqui.</li>';
  }
  $('#filtros-cob').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    filtroC = b.dataset.f;
    $$('#filtros-cob .chip[data-f]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    desenharCob();
  });
  $('#lista-cob').addEventListener('click', (e) => { const f = e.target.closest('[data-ficha-esc]'); if (f) abrirFichaEsc(Number(f.dataset.fichaEsc)); });
  ligarCobrancas($('#lista-cob'), () => carregarCobranca());
  $('#form-gerar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ref = e.target.referencia.value;
    if (!confirm(`Gerar as mensalidades de ${mesBR(ref)} para todos os escritórios pagantes?`)) return;
    try { const r = await api('POST', 'cobrancas/gerar', { referencia: ref }); toast(r.criadas ? `${r.criadas} mensalidade${r.criadas === 1 ? '' : 's'} criada${r.criadas === 1 ? '' : 's'}${pagamentoCfg?.ativo ? `, ${r.links} com link de pagamento` : ''}.` : 'Nenhuma nova: todos já têm a deste mês (ou ninguém é pagante com valor).'); carregarCobranca(); } catch (err) { toast(err.message); }
  });

  // ---------- cupons ----------
  let cuponsCache = [];
  let cupomEditando = null;
  function abrirCupom(k) {
    cupomEditando = k ? k.id : null;
    const fc = $('#form-cupom'); fc.reset();
    $('#cupom-titulo').textContent = k ? `Cupom ${k.codigo}` : 'Novo cupom';
    if (k) {
      fc.codigo.value = k.codigo; fc.percentual.value = k.percentual ?? ''; fc.valor.value = k.valor ?? ''; fc.meses.value = k.meses ?? '';
      fc.validade.value = k.validade || ''; fc.descricao.value = k.descricao || ''; fc.ativo.checked = k.ativo;
    }
    $('#dlg-cupom').showModal();
  }
  $('#novo-cupom').addEventListener('click', () => abrirCupom(null));
  $('#lista-cupons').addEventListener('click', (e) => { const b = e.target.closest('[data-cupom]'); if (b) abrirCupom(cuponsCache.find((k) => k.id === Number(b.dataset.cupom))); });
  $('#form-cupom').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const corpo = { codigo: f.get('codigo'), percentual: f.get('percentual') || null, valor: f.get('valor') || null, meses: f.get('meses') || null,
      validade: f.get('validade') || null, descricao: f.get('descricao'), ativo: f.get('ativo') === 'on' };
    try { await api(cupomEditando ? 'PATCH' : 'POST', cupomEditando ? `cupons/${cupomEditando}` : 'cupons', corpo); $('#dlg-cupom').close(); toast('Cupom salvo.'); carregarCobranca(); } catch (err) { toast(err.message); }
  });

  // ---------- ajustes: aviso e cobrança ----------
  $('#form-aviso').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const aviso = f.texto.value.trim() ? { texto: f.texto.value, publico: f.publico.value, tipo: f.tipo.value, ate: f.ate.value || null } : null;
    try { await api('PATCH', 'config', { aviso }); toast(aviso ? 'Aviso publicado. Aparece quando o escritório abrir o Rito.' : 'Aviso tirado.'); carregarAjustes(); } catch (err) { toast(err.message); }
  });
  $('#tirar-aviso').addEventListener('click', async () => {
    try { await api('PATCH', 'config', { aviso: null }); toast('Aviso tirado.'); carregarAjustes(); } catch (err) { toast(err.message); }
  });
  $('#form-cobcfg').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const corpo = { dia_vencimento: Number(f.dia_vencimento.value), suspender_apos_dias: Number(f.suspender_apos_dias.value), pix_chave: f.pix_chave.value,
      pix_nome: f.pix_nome.value, dias_parado: Number(f.dias_parado.value) };
    try { const r = await api('PATCH', 'config', corpo); toast(r.mudou ? 'Salvo.' : 'Nada mudou.'); carregarAjustes(); } catch (err) { toast(err.message); }
  });

  // ---------- registro (log) ----------
  const ACOES = {
    'escritorio.editar': 'Editou o escritório', 'escritorio.estender': 'Deu mais dias de teste', 'escritorio.cliente': 'Marcou como cliente pagante',
    'escritorio.voltar_teste': 'Voltou para teste', 'escritorio.suspender': 'Suspendeu o escritório', 'escritorio.reativar': 'Reativou o escritório',
    'escritorio.entrar_como': 'Entrou no escritório como', 'usuario.editar': 'Editou um usuário', 'usuario.encerrar_sessoes': 'Encerrou as sessões de um usuário',
    'ajustes.editar': 'Mudou os ajustes avançados', 'lead.editar': 'Editou um lead', 'lead.criar': 'Criou um lead', 'lead.apagar': 'Apagou um lead',
    'lead.nota': 'Escreveu nota num lead', 'plano.criar': 'Criou um plano', 'plano.editar': 'Editou um plano', 'plano.apagar': 'Apagou um plano',
    'config.editar': 'Mudou os ajustes da plataforma', 'cupom.criar': 'Criou um cupom', 'cupom.editar': 'Editou um cupom',
    'cobranca.gerar': 'Gerou as mensalidades', 'cobranca.criar': 'Criou uma cobrança', 'cobranca.editar': 'Editou uma cobrança', 'cobranca.link': 'Criou link de pagamento', 'cobranca.link_cancelar': 'Cancelou link de pagamento', 'cobranca.paga_online': 'Mensalidade paga online',
    'aviso.whatsapp': 'Avisou pelo WhatsApp', 'escritorio.apagar': 'Apagou o escritório (LGPD)', 'exportar.leads': 'Baixou a planilha de leads',
    'exportar.escritorios': 'Baixou a planilha de escritórios', 'exportar.cobrancas': 'Baixou a planilha de cobranças',
  };
  const CAMPOS = {
    nome: 'Nome', ativo: 'Ativo', teste_ate: 'Teste até', plano_id: 'Plano', valor_mensal: 'Valor mensal', nota_admin: 'Nota interna', documento: 'CPF/CNPJ', email: 'E-mail',
    papel: 'Papel', oab: 'OAB', telefone: 'Telefone', whatsapp: 'WhatsApp', etapa: 'Etapa', escritorio: 'Escritório', proximo_contato: 'Próximo contato',
    motivo_perda: 'Motivo da perda', preco_mensal: 'Preço', limite_usuarios: 'Máx. usuários', limite_processos: 'Máx. processos', descricao: 'Descrição',
    ordem: 'Ordem', teste_gratis: 'Teste grátis aberto', teste_dias: 'Dias de teste', cadastro_aberto: 'Cadastro aberto', sessoes_encerradas: 'Sessões encerradas',
    usuario: 'Usuário', texto: 'Texto', modulos_desligados: 'Módulos desligados', cupom_id: 'Cupom', aviso: 'Aviso', dia_vencimento: 'Dia do vencimento',
    suspender_apos_dias: 'Suspender após (dias)', pix_chave: 'Chave Pix', pix_nome: 'Recebedor Pix', dias_parado: 'Dias para "parado"', situacao: 'Situação',
    vencimento: 'Vencimento', pago_em: 'Pago em', forma: 'Forma', obs: 'Observação', desconto: 'Desconto', referencia: 'Mês', criadas: 'Criadas',
    motivo: 'Motivo', tipo: 'Tipo', linhas: 'Linhas', processos: 'Processos', clientes: 'Clientes', usuarios: 'Usuários', codigo: 'Código',
    percentual: 'Percentual', meses: 'Meses', validade: 'Validade',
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
    if (k === 'valor_mensal' || k === 'preco_mensal' || k === 'desconto' || (k === 'valor' && typeof v === 'number')) return reais(v);
    if (k === 'aviso' && typeof v === 'object') return v.texto;
    if (k === 'modulos_desligados' && Array.isArray(v)) return v.length ? v.join(', ') : 'nenhum';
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
        <label class="campo"><span class="rotulo">CPF ou CNPJ (para cobrança online)</span><input name="documento" inputmode="numeric" maxlength="18" placeholder="só números" value="${esc(c.documento || '')}"></label>
        <div class="dupla">
          <label class="campo"><span class="rotulo">Teste até</span><input name="teste_ate" type="date" value="${esc(testeAte)}"></label>
          <div class="campo"><span class="rotulo">&nbsp;</span><button class="botao" type="button" id="fe-pagante">${c.teste_ate ? 'Virou pagante' : 'Já é pagante'}</button></div>
        </div>
        <p class="mudo">Data vazia = cliente pagante (o teste não vence).</p>
        <label class="campo"><span class="rotulo">Cupom de desconto</span><select name="cupom_id"><option value="">Sem cupom</option>${f.cupons.map((k) => `<option value="${k.id}" ${k.id === c.cupom_id ? 'selected' : ''}>${esc(k.codigo)} · ${k.percentual ? `${k.percentual}%` : reais(k.valor)}${k.meses ? ` por ${k.meses} mes${k.meses === 1 ? '' : 'es'}` : ''}</option>`).join('')}</select></label>
        <fieldset class="modulos"><legend class="rotulo">Módulos desligados neste escritório</legend>
          <div class="grade-check">${f.modulos.map((m) => {
            const doPlano = (pl?.modulos_desligados || []).includes(m.id);
            return `<label class="${doPlano ? 'travado' : ''}"><input type="checkbox" name="mod" value="${m.id}" ${doPlano || (c.modulos_desligados || []).includes(m.id) ? 'checked' : ''} ${doPlano ? 'disabled' : ''}>${esc(m.nome)}${doPlano ? ' (pelo plano)' : ''}</label>`;
          }).join('')}</div>
          <p class="mudo">Marcado = some do menu do escritório e a API recusa.</p></fieldset>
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

      <div class="secao-ficha">
        <h3>Mensalidades</h3>
        ${f.cobrancas.length ? `<ul class="lista">${f.cobrancas.map((b) => itemCobranca(b, false)).join('')}</ul>` : '<p class="mudo">Nenhuma mensalidade ainda. Gere na aba Cobrança.</p>'}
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
      </div>

      <form class="secao-ficha perigo-zona form" id="fe-apagar">
        <h3>Apagar o escritório por completo</h3>
        <p class="mudo">Para pedido do cliente (LGPD). Apaga usuários, processos, clientes, conversas, documentos e arquivos. Não tem volta. Fica no registro só o nome e as contagens.</p>
        <label class="campo"><span class="rotulo">Digite o nome do escritório para confirmar</span><input name="confirmar" autocomplete="off" placeholder="${esc(c.nome)}"></label>
        <button class="botao perigo" type="submit">Apagar para sempre</button>
      </form>`;

    const recarregar = async (msg) => { toast(msg); await abrirFichaEsc(id); if (abaAtual === 'escritorios') carregarEscritorios().catch(() => {}); };
    $('#fe-dados').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = new FormData(ev.target);
      const corpo = { nome: d.get('nome'), plano_id: d.get('plano_id') || null, valor_mensal: d.get('valor_mensal'), ativo: d.get('ativo') === 'on', nota_admin: d.get('nota_admin'), cupom_id: d.get('cupom_id') || null, documento: d.get('documento'),
        modulos_desligados: $$('#fe-dados input[name=mod]:checked:not(:disabled)').map((x) => x.value) };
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
    if (!dlg.dataset.ligado) { ligarCobrancas($('#fe-corpo'), () => fichaAtual && abrirFichaEsc(fichaAtual)); dlg.dataset.ligado = '1'; }
    fichaAtual = id;
    $('#fe-apagar').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = new FormData(ev.target).get('confirmar');
      if (String(nome).trim() !== c.nome.trim()) return toast('Digite o nome exatamente como está.');
      if (!confirm(`Apagar ${c.nome} e TODOS os dados dele para sempre?`)) return;
      try { await api('DELETE', `escritorios/${id}`, { confirmar: nome }); dlg.close(); toast('Escritório apagado.'); carregarEscritorios().catch(() => {}); } catch (e) { toast(e.message); }
    });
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
    const [, cfg, reg, mods] = await Promise.all([garantirPlanos(true), api('GET', 'config'), api('GET', 'registro'), api('GET', 'modulos')]);
    modulosCache = mods.modulos;
    desenharPlanos();
    const fa = $('#form-aviso'); const av = cfg.config.aviso || {};
    fa.texto.value = av.texto || ''; fa.publico.value = av.publico || 'todos'; fa.tipo.value = av.tipo || 'info'; fa.ate.value = av.ate || '';
    const fb = $('#form-cobcfg');
    for (const k of ['dia_vencimento', 'suspender_apos_dias', 'pix_chave', 'pix_nome', 'dias_parado']) fb[k].value = cfg.config[k] ?? '';
    pagamentoCfg = cfg.pagamento;
    const pg = cfg.pagamento || {};
    const nomeProv = { asaas: 'Asaas', stripe: 'Stripe' }[pg.provedor] || '';
    $('#pagamento-status').innerHTML = !pg.provedor
      ? '<p><span class="selo-s">Desligada</span></p><p class="mudo">Hoje a cobrança é manual: Pix na mensagem e "Marcar paga". Para ligar o Stripe ou o Asaas, coloque as variáveis no servidor (veja abaixo) e reinicie.</p><p class="mudo mono pequeno">PAGAMENTO_PROVEDOR=stripe · STRIPE_SECRET_KEY · STRIPE_WEBHOOK_SECRET<br>ou PAGAMENTO_PROVEDOR=asaas · ASAAS_API_KEY · ASAAS_AMBIENTE · ASAAS_WEBHOOK_TOKEN</p>'
      : `<p><span class="selo-s ${pg.ativo ? 'cliente' : 'atrasado'}">${esc(nomeProv)} ${pg.ativo ? 'ligado' : 'incompleto'}</span> <span class="selo-s">${pg.ambiente === 'producao' ? 'Produção (cobra de verdade)' : 'Modo teste'}</span></p>
        ${pg.faltando?.length ? `<p class="mudo">Falta no servidor: ${esc(pg.faltando.join(', '))}.</p>` : ''}
        ${pg.webhook_url ? `<p class="mudo">Endereço do webhook para cadastrar no ${esc(nomeProv)}:</p><p class="mono pequeno quebra">${esc(pg.webhook_url)}</p>` : ''}
        <p class="mudo">Cada mensalidade ganha um link de pagamento. Quando o ${esc(nomeProv)} avisa que foi pago, a mensalidade é baixada sozinha e o escritório suspenso volta.</p>`;
    const fc = $('#form-config');
    fc.teste_gratis.checked = cfg.config.teste_gratis; fc.teste_dias.value = cfg.config.teste_dias; fc.cadastro_aberto.checked = cfg.config.cadastro_aberto;
    $('#registro-qtd').textContent = reg.registro.length ? `${reg.registro.length} mudança${reg.registro.length === 1 ? '' : 's'}` : '';
    $('#lista-registro').innerHTML = reg.registro.length ? reg.registro.map((r) => itemRegistro(r)).join('') : '<li class="mudo">Nada mudado pelo painel ainda.</li>';
  }
  function desenharPlanos() {
    $('#lista-planos').innerHTML = planosCache.length ? planosCache.map((p) => `<li class="item plano-item">
      <div class="item-cab"><div><button class="item-nome link-nome" type="button" data-plano="${p.id}">${esc(p.nome)}</button>
        <div class="item-sub">${p.limite_usuarios ? `até ${p.limite_usuarios} usuários` : 'usuários sem limite'} · ${p.limite_processos ? `até ${p.limite_processos} processos` : 'processos sem limite'}${p.modulos_desligados?.length ? ` · sem ${p.modulos_desligados.map((m) => modulosCache.find((x) => x.id === m)?.nome || m).join(', ')}` : ''}</div></div>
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
    $('#plano-modulos').innerHTML = modulosCache.map((m) => `<label><input type="checkbox" name="mod" value="${m.id}" ${(p?.modulos_desligados || []).includes(m.id) ? 'checked' : ''}>${esc(m.nome)}</label>`).join('');
    $('#apagar-plano').hidden = !p || p.escritorios > 0;
    $('#dlg-plano').showModal();
  }
  $('#novo-plano').addEventListener('click', () => abrirPlano(null));
  $('#lista-planos').addEventListener('click', (e) => { const b = e.target.closest('[data-plano]'); if (b) abrirPlano(planosCache.find((p) => p.id === Number(b.dataset.plano))); });
  $('#form-plano').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const corpo = { nome: f.get('nome'), preco_mensal: f.get('preco_mensal'), limite_usuarios: f.get('limite_usuarios') || null,
      limite_processos: f.get('limite_processos') || null, descricao: f.get('descricao'), ordem: f.get('ordem') || 0, ativo: f.get('ativo') === 'on',
      modulos_desligados: f.getAll('mod') };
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
    irPara(['visao', 'funil', 'testes', 'escritorios', 'cobranca', 'ajustes'].includes(h) ? h : 'visao');
  }
  // volta para o app (iPhone deixa a aba no fundo enquanto a pessoa está no WhatsApp): recarrega a seção
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#tela-app').hidden) carregar(abaAtual); });
  iniciar();
})();
