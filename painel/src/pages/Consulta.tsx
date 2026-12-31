// Consulta: um campo só para achar processos. O Rito entende o que foi digitado:
//   número CNJ → capa e andamentos no DataJud + publicações no DJEN · OAB ou nome → publicações no DJEN
//   CPF/CNPJ → publicações do DJEN em que o número aparece escrito, e os nomes delas para buscar também pelo nome
//   (se for de um cliente do escritório, já busca pelo nome dele). Com a API paga ligada, usa a dela
// "Por tribunal e assunto": pesquisa no DataJud pelos campos públicos da capa, em qualquer tribunal da API.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FilePlus2, Landmark, Loader2, Search } from 'lucide-react';
import { ErroApi, processosApi } from '../lib/api';
import { consultasApi, type FiltrosPesquisa, type RespostaConsultaDjen, type RespostaDataJud, type RespostaDocumento, type ProcessoConsultaDjen, type RespostaPesquisa } from '../lib/api-intimacoes';
import { formatarDataCurta, hojeIso, somarDiasIso } from '../lib/format';
import { Botao, Chips, Grupo, Migalha, Paginado, Pilula, Topo, Vazio } from '../ui/kit';

type Tipo = 'documento' | 'processo' | 'oab' | 'parte';
const NOME_TIPO: Record<Tipo, string> = { documento: 'CPF ou CNPJ', processo: 'número do processo', oab: 'OAB', parte: 'nome da parte' };
const campo = 'w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3.5 py-2.5 text-sm focus:outline-none focus:border-black/30';
const rotulo = 'block text-xs font-medium text-neutral-600 mb-1';
const mensagem = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : 'Não foi possível consultar.');
const abrirProcesso = (id: number) => window.dispatchEvent(new CustomEvent('rito:abrir-processo', { detail: id }));

export function entender(texto: string): Tipo | null {
  const t = texto.trim();
  if (/^\d{1,7}\s*[/-]?\s*[A-Za-z]{2}$/.test(t)) return 'oab';
  if (/[A-Za-zÀ-ú]/.test(t)) return t.split(/\s+/).length > 1 ? 'parte' : null;
  const d = t.replace(/\D/g, '').length;
  return d === 20 ? 'processo' : d === 11 || d === 14 ? 'documento' : null;
}

export function PaginaConsulta() {
  const [termo, setTermo] = useState('');
  const [de, setDe] = useState(somarDiasIso(hojeIso(), -365));
  const [ate, setAte] = useState(hojeIso());
  const [consultando, setConsultando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [djen, setDjen] = useState<RespostaConsultaDjen | null>(null);
  const [datajud, setDatajud] = useState<RespostaDataJud | null>(null);
  const [documento, setDocumento] = useState<Extract<RespostaDocumento, { ligado: true }> | null>(null);
  const [porDocumento, setPorDocumento] = useState<Extract<RespostaDocumento, { ligado: false }> | null>(null);
  const [modo, setModo] = useState<'direta' | 'pesquisa'>('direta');
  const [erroDatajud, setErroDatajud] = useState<string | null>(null);
  const [cadastrados, setCadastrados] = useState<Record<string, number>>({});
  const [cadastrando, setCadastrando] = useState<string | null>(null);
  const tipo = entender(termo);

  async function consultar(e: FormEvent) {
    e.preventDefault();
    const t = termo.trim();
    setErro(null); setAviso(null); setDjen(null); setDatajud(null); setErroDatajud(null); setDocumento(null); setPorDocumento(null);
    if (!tipo) { setErro('Digite o nome completo, a OAB com o estado (123456/SP), o número do processo com 20 dígitos ou o CPF ou CNPJ.'); return; }
    setConsultando(true);
    try {
      if (tipo === 'processo') {
        const [a, b] = await Promise.allSettled([consultasApi.datajud(t), consultasApi.djen({ processo: t })]);
        if (a.status === 'fulfilled') setDatajud(a.value); else setErroDatajud(mensagem(a.reason));
        if (b.status === 'fulfilled') setDjen(b.value); else setErro(mensagem(b.reason));
      } else if (tipo === 'documento') {
        const r = await consultasApi.documento(t, { de, ate });
        if (r.ligado) { setDocumento(r); return; }
        setPorDocumento(r);
        if (r.cliente) {
          setAviso(`Este documento é de ${r.cliente.nome}, cliente do escritório. Busquei também pelo nome.`);
          setDjen(await consultasApi.djen({ parte: r.cliente.nome }, { de, ate }));
        }
      } else {
        setDjen(await consultasApi.djen(tipo === 'oab' ? { oab: t } : { parte: t }, { de, ate }));
      }
    } catch (err) {
      setErro(mensagem(err));
    } finally {
      setConsultando(false);
    }
  }

  async function buscarNome(nome: string) {
    setErro(null); setDjen(null); setConsultando(true);
    try { setDjen(await consultasApi.djen({ parte: nome }, { de, ate })); } catch (err) { setErro(mensagem(err)); } finally { setConsultando(false); }
  }

  async function cadastrar(numero: string) {
    setCadastrando(numero); setErro(null);
    try {
      const r = await processosApi.criar({ numero_cnj: numero });
      setCadastrados((c) => ({ ...c, [numero]: r.processo.id }));
    } catch (err) {
      setErro(mensagem(err));
    } finally {
      setCadastrando(null);
    }
  }

  const acao = (numero: string, id: number | null) => {
    const nosso = id ?? cadastrados[numero];
    return nosso
      ? <Botao onClick={() => abrirProcesso(nosso)}>Abrir processo</Botao>
      : <Botao icone={FilePlus2} disabled={cadastrando !== null} onClick={() => void cadastrar(numero)}>{cadastrando === numero ? 'Cadastrando…' : 'Cadastrar'}</Botao>;
  };

  return (
    <div className="space-y-4">
      <Topo linha={<Migalha para="processos" rotulo="Processos" />} titulo="Consulta" sub="Ache processos nas bases oficiais do CNJ: por número, nome, OAB, CPF/CNPJ ou tribunal." />

      <Chips opcoes={[{ id: 'direta', rotulo: 'Número, nome, OAB ou CPF' }, { id: 'pesquisa', rotulo: 'Por tribunal e assunto' }]} valor={modo} onChange={(m) => { setModo(m); setErro(null); }} />

      {modo === 'pesquisa' && <Pesquisa acao={acao} erroAcao={erro} />}
      {modo === 'direta' && <>
      <section className="k-cartao">
        <form onSubmit={consultar} className="flex flex-wrap items-end gap-3">
          <div className="grow basis-72 min-w-0">
            <label className={rotulo} htmlFor="consulta-termo">O que você procura</label>
            <input id="consulta-termo" className={campo} value={termo} onChange={(e) => setTermo(e.target.value)} autoComplete="off" maxLength={150}
              placeholder="Nome completo, OAB, processo ou CPF" />
          </div>
          {tipo !== 'processo' && <>
            <div className="grow sm:grow-0"><label className={rotulo} htmlFor="consulta-de">De</label><input id="consulta-de" type="date" className={campo} value={de} max={ate} onChange={(e) => setDe(e.target.value)} /></div>
            <div className="grow sm:grow-0"><label className={rotulo} htmlFor="consulta-ate">Até</label><input id="consulta-ate" type="date" className={campo} value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></div>
          </>}
          <Botao escuro type="submit" icone={consultando ? Loader2 : Search} disabled={consultando || !termo.trim()}>{consultando ? 'Consultando…' : 'Consultar'}</Botao>
        </form>
        <p className="text-xs k-suave mt-2" aria-live="polite">
          {tipo ? `Vou buscar por ${NOME_TIPO[tipo]}. ` : ''}Período de até 366 dias. A consulta pode demorar e fica registrada em seu nome.
        </p>
      </section>

      {erro && <div className="k-aviso" data-tom="urgente" role="alert">{erro}</div>}
      {aviso && <div className="k-aviso">{aviso}</div>}

      {erroDatajud && <div className="k-aviso" data-tom="urgente" role="alert">{erroDatajud}</div>}
      {datajud && !datajud.encontrado && <div className="k-aviso">O DataJud não mostra este processo. Ele pode ser recente, estar em sigilo ou ser de um tribunal fora da base.</div>}
      {datajud?.encontrado && (
        <Grupo cartao icone={Landmark} titulo={datajud.numero_cnj} extra={acao(datajud.numero_cnj, datajud.processo_id)}>
          <dl className="grid gap-3 sm:grid-cols-2 text-sm">
            {([['Classe', datajud.classe], ['Assunto', datajud.assuntos.join(', ')], ['Órgão julgador', datajud.orgao_julgador],
              ['Tribunal', datajud.tribunal?.toUpperCase()], ['Início', datajud.data_ajuizamento && formatarDataCurta(datajud.data_ajuizamento)],
              ['Atualizado no DataJud', datajud.atualizado_em && formatarDataCurta(datajud.atualizado_em)]] as Array<[string, string | null]>)
              .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs k-suave">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {datajud.movimentos.length > 0 && <>
            <h3 className="mt-5 mb-1 text-sm font-semibold">Últimos andamentos</h3>
            <ul className="divide-y divide-black/[0.06] text-sm">
              {datajud.movimentos.map((m, i) => (
                <li key={i} className="flex gap-3 py-2"><span className="k-suave tabular-nums shrink-0">{formatarDataCurta(m.data_hora)}</span><span className="min-w-0">{m.nome}</span></li>
              ))}
            </ul>
          </>}
        </Grupo>
      )}

      {porDocumento && (
        <Grupo cartao icone={Search} titulo={`${porDocumento.djen.processos.length} ${porDocumento.djen.processos.length === 1 ? 'processo' : 'processos'} com o número ${porDocumento.djen.consulta.termo}`}>
          <p className="text-xs k-suave mb-2">O número aparece escrito nestas publicações do Diário de Justiça. Muitas publicações trazem só o nome, então esta lista não vale como certidão.</p>
          {!porDocumento.djen.consulta.completo && <div className="k-aviso mb-3">Muitas publicações para conferir: a lista pode estar incompleta. Reduza o período.</div>}
          {porDocumento.djen.processos.length === 0
            ? <Vazio icone={Search} titulo="Nenhuma publicação com este número">Mude o período ou digite o nome completo da pessoa ou empresa.</Vazio>
            : <Paginado itens={porDocumento.djen.processos} rotulo="processos" reiniciarCom={porDocumento}>{(vis) => (
              <ul className="divide-y divide-black/[0.06]">
                {vis.map((p) => <Linha key={p.numero_cnj} numero={p.numero_cnj} tribunal={p.tribunal} acao={acao(p.numero_cnj, p.processo_id)} detalhes={detalhesDjen(p)} />)}
              </ul>
            )}</Paginado>}
          {porDocumento.djen.nomes.length > 0 && (
            <div className="mt-4">
              <p className="text-sm mb-2">Para achar mais processos, busque pelo nome de quem tem este documento:</p>
              <div className="flex flex-wrap gap-2">{porDocumento.djen.nomes.map((n) => <Botao key={n} disabled={consultando} onClick={() => void buscarNome(n)}>{n}</Botao>)}</div>
            </div>
          )}
        </Grupo>
      )}

      {djen && (
        <Grupo cartao icone={Search} titulo={djen.consulta.tipo === 'processo' ? 'Publicações no Diário de Justiça' : `${djen.processos.length} ${djen.processos.length === 1 ? 'processo' : 'processos'} · ${djen.consulta.termo}`}>
          {!djen.consulta.completo && <div className="k-aviso mb-3">Muitas publicações: a lista pode estar incompleta. Reduza o período.</div>}
          {djen.aviso && djen.processos.length > 0 && <div className="k-aviso mb-3">{djen.aviso}</div>}
          {djen.processos.length === 0
            ? <Vazio icone={Search} titulo="Nenhuma publicação encontrada">{djen.consulta.tipo === 'processo' ? 'O Diário de Justiça não tem publicação deste processo.' : 'Confira a grafia ou mude o período.'}</Vazio>
            : <Paginado itens={djen.processos} rotulo="processos" reiniciarCom={djen}>{(vis) => (
              <ul className="divide-y divide-black/[0.06]">
                {vis.map((p) => (
                  <li key={p.numero_cnj} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><span className="tabular-nums">{p.numero_cnj}</span>{p.tribunal && <Pilula tom="suave" semPonto>{p.tribunal}</Pilula>}</div>
                      <p className="text-xs k-suave mt-0.5">
                        {[...detalhesDjen(p), p.polo && `polo ${p.polo}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {djen.consulta.tipo !== 'processo' || !datajud?.encontrado ? acao(p.numero_cnj, p.processo_id) : null}
                  </li>
                ))}
              </ul>
            )}</Paginado>}
        </Grupo>
      )}
      {documento && (
        <Grupo cartao icone={Search} titulo={`${documento.total} ${documento.total === 1 ? 'processo' : 'processos'} · ${documento.termo}`}>
          <p className="text-xs k-suave mb-2">Restam {documento.restantes} de {documento.limite} buscas por CPF/CNPJ neste mês.{documento.total > documento.processos.length ? ` Mostrando ${documento.processos.length}.` : ''}</p>
          {documento.processos.length === 0 ? <Vazio icone={Search} titulo="Nenhum processo encontrado">Processos em sigilo não aparecem.</Vazio>
            : <Paginado itens={documento.processos} rotulo="processos" reiniciarCom={documento}>{(vis) => (
              <ul className="divide-y divide-black/[0.06]">
                {vis.map((p) => (
                  <Linha key={p.numero_cnj} numero={p.numero_cnj} tribunal={p.tribunal} acao={acao(p.numero_cnj, p.processo_id)} selo={p.possivel_homonimo ? 'Possível homônimo' : undefined}
                    detalhes={[p.classe, p.assunto, p.data_ajuizamento && `início em ${formatarDataCurta(p.data_ajuizamento)}`, p.partes.slice(0, 4).map((x) => x.nome).join(', ')]} />
                ))}
              </ul>
            )}</Paginado>}
        </Grupo>
      )}
      </>}
    </div>
  );
}

const detalhesDjen = (p: ProcessoConsultaDjen) => [`${p.publicacoes} ${p.publicacoes === 1 ? 'publicação' : 'publicações'}`, `última em ${formatarDataCurta(p.ultima_publicacao)}`, p.ultimo_tipo];

function Linha({ numero, tribunal, detalhes, acao, selo }: { numero: string; tribunal: string | null; detalhes: Array<string | null | undefined | false>; acao: ReactNode; selo?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 grow basis-60">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><span className="tabular-nums">{numero}</span>{tribunal && <Pilula tom="suave" semPonto>{tribunal.toUpperCase()}</Pilula>}{selo && <Pilula tom="alerta">{selo}</Pilula>}</div>
        <p className="text-xs k-suave mt-0.5">{detalhes.filter(Boolean).join(' · ')}</p>
      </div>
      {acao}
    </li>
  );
}

const GRAUS = [['', 'Todos'], ['G1', '1º grau'], ['G2', '2º grau'], ['JE', 'Juizado especial'], ['TR', 'Turma recursal'], ['SUP', 'Tribunal superior']];

function Pesquisa({ acao, erroAcao }: { acao: (numero: string, id: number | null) => ReactNode; erroAcao: string | null }) {
  const [tribunais, setTribunais] = useState<Array<{ indice: string; segmento: string }>>([]);
  const [f, setF] = useState<FiltrosPesquisa>({ tribunal: '' });
  const [feita, setFeita] = useState<FiltrosPesquisa | null>(null);
  const [res, setRes] = useState<RespostaPesquisa | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { consultasApi.tribunais().then((r) => setTribunais(r.tribunais)).catch((e) => setErro(mensagem(e))); }, []);
  const mudar = (k: keyof FiltrosPesquisa) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));
  const segmentos = [...new Set(tribunais.map((t) => t.segmento))];

  async function buscar(filtros: FiltrosPesquisa, depois?: number) {
    setBuscando(true); setErro(null);
    if (!depois) { setRes(null); setFeita(filtros); }
    try {
      const r = await consultasApi.pesquisar(filtros, depois);
      setRes((a) => (depois && a ? { ...r, total: a.total, total_minimo: a.total_minimo, processos: [...a.processos, ...r.processos] } : r));
    } catch (e) { setErro(mensagem(e)); } finally { setBuscando(false); }
  }
  const texto = (k: 'classe' | 'assunto' | 'orgao', nome: string, exemplo: string) => (
    <div><label className={rotulo} htmlFor={`p-${k}`}>{nome}</label><input id={`p-${k}`} className={campo} value={f[k] || ''} onChange={mudar(k)} placeholder={exemplo} maxLength={100} /></div>
  );

  return (
    <>
      <section className="k-cartao">
        <form onSubmit={(e) => { e.preventDefault(); void buscar(f); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><label className={rotulo} htmlFor="p-tribunal">Tribunal</label>
            <select id="p-tribunal" required className={campo} value={f.tribunal} onChange={mudar('tribunal')}>
              <option value="">Escolha</option>
              {segmentos.map((s) => <optgroup key={s} label={s}>{tribunais.filter((t) => t.segmento === s).map((t) => <option key={t.indice} value={t.indice}>{t.indice.toUpperCase()}</option>)}</optgroup>)}
            </select></div>
          {texto('classe', 'Classe', 'Execução Fiscal ou 1116')}
          {texto('assunto', 'Assunto', 'Dano moral')}
          {texto('orgao', 'Órgão julgador', '2ª Vara Cível de Cuiabá')}
          <div><label className={rotulo} htmlFor="p-grau">Grau</label><select id="p-grau" className={campo} value={f.grau || ''} onChange={mudar('grau')}>{GRAUS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0"><label className={rotulo} htmlFor="p-de">Início de</label><input id="p-de" type="date" className={campo} value={f.de || ''} onChange={mudar('de')} /></div>
            <div className="min-w-0"><label className={rotulo} htmlFor="p-ate">até</label><input id="p-ate" type="date" className={campo} value={f.ate || ''} onChange={mudar('ate')} /></div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3">
            <Botao escuro type="submit" icone={buscando ? Loader2 : Search} disabled={buscando || !f.tribunal || !(f.classe?.trim() || f.assunto?.trim() || f.orgao?.trim())}>{buscando ? 'Pesquisando…' : 'Pesquisar'}</Botao>
            <p className="text-xs k-suave">Preencha a classe, o assunto ou o órgão. O DataJud não informa o nome das partes.</p>
          </div>
        </form>
      </section>
      {(erro || erroAcao) && <div className="k-aviso" data-tom="urgente" role="alert">{erro || erroAcao}</div>}
      {res && feita && (
        <Grupo cartao icone={Landmark} titulo={`${res.total_minimo ? 'Mais de ' : ''}${res.total.toLocaleString('pt-BR')} ${res.total === 1 ? 'processo' : 'processos'} · ${feita.tribunal.toUpperCase()}`}>
          {res.processos.length === 0 ? <Vazio icone={Search} titulo="Nenhum processo encontrado">Use menos palavras ou tire um dos filtros.</Vazio> : (
            <ul className="divide-y divide-black/[0.06]">
              {res.processos.map((p, i) => (
                <Linha key={`${p.numero_cnj}-${i}`} numero={p.numero_cnj} tribunal={p.grau} acao={acao(p.numero_cnj, p.processo_id)}
                  detalhes={[p.classe, p.assuntos.join(', '), p.orgao_julgador, p.data_ajuizamento && `início em ${formatarDataCurta(p.data_ajuizamento)}`]} />
              ))}
            </ul>
          )}
          {res.depois && <Botao className="mt-3 self-center" disabled={buscando} onClick={() => void buscar(feita, res.depois ?? undefined)}>{buscando ? 'Carregando…' : 'Carregar mais'}</Botao>}
        </Grupo>
      )}
    </>
  );
}
