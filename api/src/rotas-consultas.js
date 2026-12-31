// Rotas de consulta no nível de uma API jurídica completa (referência: Escavador), só com fontes gratuitas e oficiais:
//   capa, partes e resumo técnico do processo · tribunais cobertos · consulta avulsa no DJEN (por OAB, nome de parte ou
//   número, agrupada por processo, com registro de quem consultou) · nome de cliente monitorado (novos processos).
import { linha, linhas, query } from './db.js';
import { falha, texto, inteiro, data, booleano } from './http.js';
import { exigirJuridico, exigirAdvogado, excedeu } from './auth.js';
import { consultarComunicacoes, ErroDjen } from './djen.js';
import { consultarProcesso, normalizar, pesquisarProcessos, ErroDataJud } from './datajud.js';
import { consultarDocumento, situacaoDocumento, mascararDocumento } from './consulta-documento.js';
import { publicacoesComDocumento } from './documento-djen.js';
import { cpfValido, cnpjValido } from './sigilo.js';
import { lerNumeroCnj } from './cnj.js';
import { somarDias, diasEntre, hoje as hojeLocal } from './datas.js';
import { capaDoProcesso, envolvidosDoProcesso, resumoTecnico, tribunaisCobertos } from './processo-dados.js';
import { agruparPorProcesso, consultarTermo } from './termos.js';
import { emSegundoPlano, consultandoDjen } from './intimacoes.js';
import { cadastrarComClientes } from './rotas-processos.js';

const JANELA_MAX_DIAS = 366;
const GRAUS = new Set(['G1', 'G2', 'JE', 'TR', 'SUP']);
// número → id dos processos que o escritório já tem (só os que a pessoa pode ver, pela RLS)
const cadastradosDe = async (numeros) => new Map((await linhas('SELECT id, numero_limpo FROM processos WHERE numero_limpo = ANY($1)', [numeros])).map((p) => [p.numero_limpo, p.id]));

// período pedido, com o padrão de 90 dias e o teto de JANELA_MAX_DIAS
function lerPeriodo(pedidoDe, pedidoAte) {
  const ate = data(pedidoAte, { campo: 'ate' }) || hojeLocal();
  const de = data(pedidoDe, { campo: 'de' }) || somarDias(ate, -90);
  if (de > ate) falha(400, 'Período invertido.');
  if (diasEntre(de, ate) > JANELA_MAX_DIAS) falha(400, `Período de no máximo ${JANELA_MAX_DIAS} dias.`);
  return { de, ate };
}
async function noDjen(fn) {
  try { return await fn(); } catch (e) {
    if (e instanceof ErroDjen) falha(e.temporario ? 503 : 400, e.message);
    throw e;
  }
}
// um processo achado no DJEN, como a tela mostra
const processoDjen = (g, cadastrados) => ({
  numero_cnj: g.numero_cnj, tribunal: g.sigla_tribunal, publicacoes: g.publicacoes, primeira_publicacao: g.primeira_data, ultima_publicacao: g.ultima_data,
  ultimo_tipo: g.tipo_documento, processo_id: cadastrados.get(g.numero_limpo) || null,
});
const maisRecente = (a, b) => b.ultima_data.localeCompare(a.ultima_data);

export async function rotasConsultas(req, caminho, corpo, u, params) {
  const m = req.method;
  let r;

  if (caminho === '/api/tribunais' && m === 'GET') return [200, tribunaisCobertos()];

  // ---------- dados do processo ----------
  if ((r = caminho.match(/^\/api\/processos\/(\d+)\/(capa|envolvidos|resumo)$/)) && m === 'GET') {
    exigirJuridico(u);
    const p = await linha('SELECT * FROM processos WHERE id = $1', [Number(r[1])]); // a RLS já esconde o que a pessoa não vê
    if (!p) falha(404, 'Processo não encontrado.');
    if (r[2] === 'capa') return [200, { capa: await capaDoProcesso(p) }];
    if (r[2] === 'envolvidos') return [200, await envolvidosDoProcesso(p.id)];
    return [200, { resumo: await resumoTecnico(p) }];
  }

  // ---------- tela Consulta ----------
  // Capa e últimos andamentos no DataJud, sem cadastrar o processo.
  if (caminho === '/api/consultas/datajud' && m === 'GET') {
    exigirAdvogado(u);
    if (excedeu(`consulta-datajud:${u.id}`, 30, 60)) falha(429, 'Muitas consultas seguidas. Espere alguns minutos.');
    const cnj = lerNumeroCnj(params.get('processo'));
    if (cnj.erro) falha(400, cnj.erro);
    let d;
    try { d = normalizar(await consultarProcesso(cnj.limpo, cnj.tribunal, { tentativas: 1, tempoLimite: 25000 })); } catch (e) {
      if (!(e instanceof ErroDataJud)) throw e;
      falha(503, e.temporario ? 'O DataJud está ocupado ou fora do ar. Tente de novo em instantes.' : 'O DataJud não está disponível para este processo.');
    }
    if (!d.encontrado || d.nivel_sigilo > 0) return [200, { encontrado: false }];
    const nosso = await linha('SELECT id FROM processos WHERE numero_limpo = $1', [cnj.limpo]);
    return [200, {
      encontrado: true, numero_cnj: cnj.formatado, tribunal: cnj.tribunal, processo_id: nosso?.id || null,
      classe: d.classe, orgao_julgador: d.orgao_julgador, data_ajuizamento: d.data_ajuizamento, atualizado_em: d.atualizado_em,
      assuntos: d.assuntos.map((a) => a.nome).filter(Boolean).slice(0, 5),
      movimentos: d.movimentos.slice(-8).reverse().map((x) => ({ data_hora: x.data_hora, nome: x.nome, orgao: x.orgao })),
    }];
  }
  // Pesquisa num tribunal por classe, assunto, órgão julgador, município, grau e período de ajuizamento.
  if (caminho === '/api/consultas/datajud/pesquisa' && m === 'GET') {
    exigirAdvogado(u);
    if (excedeu(`consulta-datajud:${u.id}`, 30, 60)) falha(429, 'Muitas consultas seguidas. Espere alguns minutos.');
    const tribunal = params.get('tribunal');
    if (!tribunaisCobertos().tribunais.some((t) => t.indice === tribunal)) falha(400, 'Escolha o tribunal.');
    const f = {
      classe: texto(params.get('classe'), { campo: 'a classe', max: 100 }), assunto: texto(params.get('assunto'), { campo: 'o assunto', max: 100 }),
      orgao: texto(params.get('orgao'), { campo: 'o órgão julgador', max: 100 }), grau: texto(params.get('grau'), { campo: 'o grau', max: 5 }),
      municipio: /^\d{4,7}$/.test(params.get('municipio') || '') ? Number(params.get('municipio')) : null,
      de: data(params.get('de'), { campo: 'de' }), ate: data(params.get('ate'), { campo: 'ate' }),
      depois: /^\d{1,15}$/.test(params.get('depois') || '') ? Number(params.get('depois')) : null,
    };
    if (f.grau && !GRAUS.has(f.grau)) falha(400, 'Grau inválido.');
    if (!f.classe && !f.assunto && !f.orgao) falha(400, 'Preencha a classe, o assunto ou o órgão julgador.');
    if (f.de && f.ate && f.de > f.ate) falha(400, 'Período invertido.');
    let res;
    try { res = await pesquisarProcessos(tribunal, f); } catch (e) {
      if (!(e instanceof ErroDataJud)) throw e;
      falha(503, e.temporario ? 'O DataJud está ocupado ou fora do ar. Tente de novo em instantes.' : 'O DataJud não está disponível agora.');
    }
    const achados = res.registros.map((p) => ({ ...p, cnj: lerNumeroCnj(p.numero) })).filter((p) => !p.cnj.erro);
    const cadastrados = await cadastradosDe(achados.map((p) => p.cnj.limpo));
    if (!f.depois) {
      await query(`INSERT INTO consultas_registro (usuario_id, tipo, termo, periodo_de, periodo_ate, resultados) VALUES ($1, 'datajud', $2, $3, $4, $5)`,
        [u.id, [tribunal.toUpperCase(), f.classe, f.assunto, f.orgao, f.grau].filter(Boolean).join(' · '), f.de, f.ate, Math.min(res.total, 2147483647)]);
    }
    return [200, { total: res.total, total_minimo: res.total_minimo, depois: res.depois,
      processos: achados.map(({ cnj, numero, ...p }) => ({ numero_cnj: cnj.formatado, tribunal, ...p, processo_id: cadastrados.get(cnj.limpo) || null })) }];
  }
  // CPF/CNPJ: procura o número escrito no teor das publicações do DJEN (de graça) e diz se é de um cliente do escritório.
  // Com a API paga ligada, usa a dela. POST: o documento não fica no endereço.
  if (caminho === '/api/consultas/documento' && m === 'POST') {
    exigirAdvogado(u);
    if (u.via_token) falha(403, 'Faça isso com login, não com token de API.');
    if (excedeu(`consulta-documento:${u.id}`, 30, 60)) falha(429, 'Muitas consultas seguidas. Espere alguns minutos.');
    const doc = String(corpo.documento ?? '').replace(/\D/g, '');
    if (!cpfValido(doc) && !cnpjValido(doc)) falha(400, 'CPF ou CNPJ inválido. Confira os números.');
    const antes = await situacaoDocumento();
    if (!antes.ligado) {
      const { de, ate } = lerPeriodo(corpo.de, corpo.ate);
      const cliente = await linha('SELECT id, nome FROM clientes WHERE cpf_cnpj = $1', [doc]) || null;
      const res = await noDjen(() => publicacoesComDocumento(doc, { inicio: de, fim: ate }));
      const grupos = agruparPorProcesso(res.itens, '').sort(maisRecente);
      const cadastrados = await cadastradosDe(grupos.map((g) => g.numero_limpo));
      const tipo = doc.length === 11 ? 'cpf' : 'cnpj';
      const termo = mascararDocumento(doc);
      await query('INSERT INTO consultas_registro (usuario_id, tipo, termo, periodo_de, periodo_ate, resultados) VALUES ($1, $2, $3, $4, $5, $6)',
        [u.id, tipo, termo, de, ate, grupos.length]);
      return [200, { ligado: false, cliente, djen: { consulta: { tipo, termo, de, ate, completo: res.completo }, nomes: res.nomes, processos: grupos.map((g) => processoDjen(g, cadastrados)) } }];
    }
    const res = await consultarDocumento(doc, u);
    const cadastrados = await cadastradosDe(res.processos.map((p) => p.numero_limpo));
    return [200, { ligado: true, termo: res.termo, total: res.total, restantes: (await situacaoDocumento()).restantes, limite: antes.limite,
      processos: res.processos.map(({ numero_limpo, ...p }) => ({ ...p, processo_id: cadastrados.get(numero_limpo) || null })) }];
  }

  // ---------- consulta avulsa no DJEN ----------
  if (caminho === '/api/consultas/djen' && m === 'GET') {
    exigirAdvogado(u);
    if (excedeu(`consulta-djen:${u.id}`, 30, 60)) falha(429, 'Muitas consultas seguidas. Espere alguns minutos.');
    const { de, ate } = lerPeriodo(params.get('de'), params.get('ate'));
    let filtro, tipo, termo;
    if (params.get('oab')) {
      const mo = String(params.get('oab')).toUpperCase().match(/^(\d{1,7})\s*[/-]?\s*([A-Z]{2})$/);
      if (!mo) falha(400, 'OAB no formato 123456/SP.');
      filtro = { numeroOab: mo[1], ufOab: mo[2], inicio: de, fim: ate }; tipo = 'oab'; termo = `${mo[1]}/${mo[2]}`;
    } else if (params.get('parte')) {
      termo = texto(params.get('parte'), { campo: 'o nome', max: 150 });
      if (!termo || termo.trim().split(/\s+/).length < 2) falha(400, 'Informe o nome completo da parte (nome e sobrenome).');
      filtro = { nomeParte: termo, inicio: de, fim: ate }; tipo = 'parte';
    } else if (params.get('processo')) {
      const cnj = lerNumeroCnj(params.get('processo'));
      if (cnj.erro) falha(400, cnj.erro);
      filtro = { numeroProcesso: cnj.limpo }; tipo = 'processo'; termo = cnj.formatado;
    } else falha(400, 'Informe oab, parte ou processo.');
    const res = await noDjen(() => consultarComunicacoes(filtro));
    const grupos = agruparPorProcesso(res.itens, tipo === 'parte' ? termo : '');
    // já cadastrados (e visíveis para quem consultou)
    const cadastrados = await cadastradosDe(grupos.map((g) => g.numero_limpo));
    await query(`INSERT INTO consultas_registro (usuario_id, tipo, termo, periodo_de, periodo_ate, resultados) VALUES ($1, $2, $3, $4, $5, $6)`,
      [u.id, tipo, termo, tipo === 'processo' ? null : de, tipo === 'processo' ? null : ate, grupos.length]);
    return [200, {
      consulta: { tipo, termo, de: tipo === 'processo' ? null : de, ate: tipo === 'processo' ? null : ate, fonte: 'DJEN (CNJ)', completo: res.completo },
      processos: grupos.sort(maisRecente).map((g) => ({
        ...processoDjen(g, cadastrados), polo: tipo === 'parte' ? (g.polo === 'P' ? 'passivo' : g.polo === 'A' ? 'ativo' : null) : undefined,
      })),
      aviso: tipo === 'parte' ? 'Nomes iguais (homônimos) aparecem juntos: confira antes de agir.' : null,
    }];
  }
  if (caminho === '/api/consultas' && m === 'GET') {
    exigirJuridico(u);
    const todos = u.papel === 'dono' && params.get('de') === 'todos';
    return [200, { consultas: await linhas(`SELECT c.id, c.tipo, c.termo, c.periodo_de, c.periodo_ate, c.resultados, c.criado_em, us.nome AS usuario
      FROM consultas_registro c LEFT JOIN usuarios us ON us.id = c.usuario_id
      WHERE ($1::boolean OR c.usuario_id = $2) ORDER BY c.id DESC LIMIT 200`, [todos, u.id]) }];
  }

  // ---------- nome de cliente monitorado ----------
  if (caminho === '/api/termos' && m === 'GET') {
    exigirJuridico(u);
    const lista = await linhas(`SELECT t.*, c.nome AS cliente_nome,
        (SELECT count(*) FROM termo_aparicoes a WHERE a.termo_id = t.id AND a.vista_em IS NULL AND a.processo_id IS NULL)::int AS novas
      FROM termos_monitorados t JOIN clientes c ON c.id = t.cliente_id WHERE t.ativo ORDER BY t.id DESC`);
    return [200, { termos: lista.map((t) => ({ ...t, consultando: consultandoDjen(`termo:${u.conta_id}:${t.id}`) })) }];
  }
  if (caminho === '/api/termos' && m === 'POST') {
    exigirAdvogado(u);
    const clienteId = inteiro(corpo.cliente_id, { campo: 'o cliente', obrigatorio: true });
    const c = await linha('SELECT id, nome FROM clientes WHERE id = $1 AND ativo', [clienteId]);
    if (!c) falha(404, 'Cliente não encontrado.');
    const termo = (texto(corpo.termo, { campo: 'o nome', max: 150 }) || c.nome).trim();
    if (termo.split(/\s+/).length < 2) falha(400, 'Use o nome completo (nome e sobrenome), como sai nas publicações.');
    if (Number((await linha('SELECT count(*) AS n FROM termos_monitorados WHERE ativo')).n) >= 200) falha(409, 'Limite de 200 nomes monitorados.');
    const t = await linha(`INSERT INTO termos_monitorados (cliente_id, termo, criado_por) VALUES ($1, $2, $3)
      ON CONFLICT (conta_id, cliente_id, termo) DO UPDATE SET ativo = true RETURNING *`, [c.id, termo, u.id]);
    const consultando = emSegundoPlano(`termo:${u.conta_id}:${t.id}`, () => consultarTermo(u.conta_id, t.id, { manual: true }));
    return [201, { termo: { ...t, cliente_nome: c.nome }, consultando }];
  }
  if ((r = caminho.match(/^\/api\/termos\/(\d+)$/)) && m === 'DELETE') {
    exigirAdvogado(u);
    if (!(await query('UPDATE termos_monitorados SET ativo = false WHERE id = $1 AND ativo', [Number(r[1])])).rowCount) falha(404, 'Monitoramento não encontrado.');
    return [200, { ok: true }];
  }
  if ((r = caminho.match(/^\/api\/termos\/(\d+)\/consultar$/)) && m === 'POST') {
    exigirAdvogado(u);
    const t = await linha(`SELECT id, consultado_em > now() - interval '5 minutes' AS recente FROM termos_monitorados WHERE id = $1 AND ativo`, [Number(r[1])]);
    if (!t) falha(404, 'Monitoramento não encontrado.');
    const chave = `termo:${u.conta_id}:${t.id}`;
    if (consultandoDjen(chave)) return [202, { em_andamento: true }];
    if (t.recente) falha(429, 'Este nome acabou de ser consultado. Tente de novo em 5 minutos (limite do DJEN).');
    emSegundoPlano(chave, () => consultarTermo(u.conta_id, t.id, { manual: true }));
    return [202, { em_andamento: true }];
  }
  if (caminho === '/api/termos/aparicoes' && m === 'GET') {
    exigirJuridico(u);
    const novas = booleano(params.get('novas'), false);
    return [200, { aparicoes: await linhas(`SELECT a.*, t.termo, t.cliente_id, c.nome AS cliente_nome
      FROM termo_aparicoes a JOIN termos_monitorados t ON t.id = a.termo_id JOIN clientes c ON c.id = t.cliente_id
      WHERE ($1::boolean IS FALSE OR (a.vista_em IS NULL AND a.processo_id IS NULL)) ORDER BY a.ultima_data DESC, a.id DESC LIMIT 200`, [novas]) }];
  }
  if ((r = caminho.match(/^\/api\/termos\/aparicoes\/(\d+)\/(cadastrar|ignorar)$/)) && m === 'POST') {
    exigirAdvogado(u);
    const a = await linha(`SELECT a.*, t.cliente_id FROM termo_aparicoes a JOIN termos_monitorados t ON t.id = a.termo_id WHERE a.id = $1`, [Number(r[1])]);
    if (!a) falha(404, 'Aparição não encontrada.');
    if (r[2] === 'ignorar') {
      await query('UPDATE termo_aparicoes SET vista_em = now() WHERE id = $1', [a.id]);
      return [200, { ok: true, saiu_do_radar: true }];
    }
    const polo = a.polo === 'P' ? 'passivo' : 'ativo';
    const res = await cadastrarComClientes(a.numero_limpo, u, { cliente_ids: [a.cliente_id], polo });
    await query('UPDATE termo_aparicoes SET processo_id = $2, vista_em = now() WHERE id = $1', [a.id, res.processo.id]);
    return [201, { processo_id: res.processo.id, novo: res.novo, saiu_do_radar: true }];
  }
  return null;
}
