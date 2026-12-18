import { useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import type { SessaoRito } from '../lib/api';

// Aviso que o painel geral do Rito publica para os escritórios (manutenção, novidade, cobrança...).
// Fechado, não volta até o aviso mudar (a chave é o id do aviso).
export default function AvisoPlataforma({ sessao }: { sessao: SessaoRito }) {
  const aviso = sessao.plataforma?.aviso;
  const chave = `rito-aviso-fechado:${aviso?.id || ''}`;
  const [fechado, setFechado] = useState(() => {
    try { return !!aviso?.id && localStorage.getItem(chave) === '1'; } catch { return false; }
  });
  if (!aviso || fechado) return null;
  const alerta = aviso.tipo === 'alerta';
  return (
    <div
      role="status"
      className={`mt-2 mb-3 flex items-start gap-3 rounded-lg border px-4 py-3 text-[15px] ${alerta
        ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100'
        : 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100'}`}
    >
      <Megaphone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="flex-1 whitespace-pre-wrap">{aviso.texto}</p>
      <button
        type="button"
        aria-label="Fechar aviso"
        className="-m-1 rounded p-1 opacity-70 hover:opacity-100"
        onClick={() => { try { localStorage.setItem(chave, '1'); } catch { /* sem armazenamento */ } setFechado(true); }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
