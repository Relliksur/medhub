// O desenho do plano: Canvas de 7 blocos (especificação 5.3) e a jornada em degraus.
import React from 'react';
import { BLOCOS, brl, brl2, calcular, num, tem } from '../engine/plano';
import { frase, haTempo, lerFases, linhaDoTempo } from '../engine/motor';

// O que cada bloco mostra: [rótulo, texto]. Só o que foi preenchido.
export function linhas(p, k) {
  const c = calcular(p);
  const L = (r, v, un = '') => (tem(v) ? [[r, `${frase(v)}${un}`]] : []);
  switch (k) {
    case 'paciente': return [...L('', p.paciente.perfil), ...L('Problema', p.problema.queixa), ...L('Convive com isso há', haTempo(p)), ...L('Deixou de', p.problema.deixou), ...L('Quer de volta', p.paciente.desejo), ...L('Por que não resolveu antes', p.problema.porque), ...L('Seu diferencial', p.paciente.patologias), ...L('Também quer', p.paciente.objetivo2)];
    case 'plano': return [...L('Causas que trata', p.promessa.causas), ...L('Por que é diferente', p.promessa.diferente), ...L('Como resolve', p.promessa.como), ...L('Meta', p.promessa.resultado.replace(/^meta:\s*(.)/i, (_, x) => x.toUpperCase())), ...L('Promessa', p.promessa.frase), ...(lerFases(p).length ? [['Fases', lerFases(p).map((f) => f.nome).join(' → ')]] : []), ...L('Primeira vitória', p.jornada.micro), ...p.pilha.itens.filter((i) => tem(i.ent)).map((i) => [frase(i.obs) || 'Item', frase(i.ent)]), ...L('Garantia de processo', p.pilha.garantia), ...L('Bônus', p.pilha.bonus)];
    case 'conexao': return [...L('Conexão', p.conexao.ponte), ...L('Perguntas', p.conexao.perguntas), ...L('Quem apresenta', p.ciclo.quem), ...L('Dois caminhos', p.conexao.caminhos), ...L('Analogia', p.conexao.analogias), ...L('Próxima fase', p.ciclo.renovacao), ...L('Indicação', p.ciclo.indicacao)];
    case 'receita': return [...(c.cons ? [['Faixa que você fala', `${brl(c.alvo)} a ${brl(c.X2)}`], ['Valor-alvo', brl(c.alvo)], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)]] : []), ...L('Pagamento', p.invest.pagamento), ...L('Contrato', p.invest.contrato), ...L('Primeiros pacientes', p.invest.primeiros)];
    case 'entregas': return [...L('', p.entregas.procedimentos), ...L('Check-in', [p.entre.quando, p.entre.canal].filter(tem).map(frase).join(', ')), ...L('Como medir', p.metricas.scores), ...L('Alertas', p.metricas.alertas)];
    case 'parceiros': return [...p.parceiros.filter((x) => tem(x.quem)).map((x) => [frase(x.quem), num(x.sessoes) ? `${x.sessoes} × ${brl(num(x.valor))}` : 'sessões a definir']), ...L('Pagamento', p.parcPag)];
    case 'custos': return c.cons ? [['Seu tempo', brl(c.tempo)], ['Parceiros e insumos', brl(c.terceiros)], ['Impostos', brl(c.impostos)], ['Sobra para você', brl(c.sobra)]] : [];
    default: return [];
  }
}

export function Canvas({ p, ativo, vivo = false, aoClicar }) {
  return (
    <div className={`canvas ${vivo ? 'vivo' : ''}`}>
      {BLOCOS.map((b) => {
        const l = linhas(p, b.k);
        const Tag = aoClicar ? 'button' : 'section';
        return (
          <Tag key={b.k} {...(aoClicar ? { type: 'button', onClick: () => aoClicar(b.k), 'aria-label': `Abrir o bloco ${b.n}, ${b.t}` } : {})}
            className={`cel ${b.k} ${ativo === b.k ? 'ativo' : ''} ${p.done[b.k] ? 'pronto' : ''}`} style={{ gridArea: b.k }}>
            <span className="cel-t"><b>{b.n}</b>{b.t}{p.done[b.k] && <i className="ponto" title="Concluído" />}</span>
            {l.length ? (vivo ? <span className="cel-r">{l.slice(0, 4).map(([r, t], i) => <span key={i}>{r && <em>{r}: </em>}{t}</span>)}</span>
              : <dl>{l.map(([r, t], i) => <div key={i} className={!r ? 'sozinho' : ''}>{r && <dt>{r}</dt>}<dd>{t}</dd></div>)}</dl>)
              : <span className="cel-q">{b.q}</span>}
          </Tag>
        );
      })}
    </div>
  );
}

// A jornada: cada fase é um degrau mais alto que o anterior. Embaixo, a régua das semanas com
// consultas (pontos), check-ins (riscos) e os marcos.
export function Jornada({ p, mini = false, paciente = false }) {
  const l = linhaDoTempo(p);
  if (!l.fases.length) return mini ? null : <p className="fraco">As fases aparecem aqui quando você desenhar a jornada, no bloco Plano.</p>;
  const pos = (s) => `${(Math.min(s, l.fim) / l.fim) * 100}%`;
  const marcos = l.marcos.filter((m) => !(paciente && m.tipo === 'renovacao'));
  return (
    <div className={`jornada ${mini ? 'mini' : ''}`}>
      <ol className="degraus">
        {l.fases.map((f, i) => (
          <li key={i} style={{ '--g': Math.max(1, f.ate - f.de + 1), '--h': (i + 1) / l.fases.length, '--i': i }}>
            <div className="degrau"><b>{f.nome}</b>{!mini && f.objetivo && <span>{f.objetivo}</span>}{!mini && <small>{f.de === f.ate ? `Semana ${f.de}` : `Semanas ${f.de} a ${f.ate}`}</small>}</div>
          </li>
        ))}
      </ol>
      <div className="regua" aria-hidden="true">
        {l.checkins && Array.from({ length: l.fim - 1 }, (_, i) => <i key={i} className="risco" style={{ left: pos(i + 1) }} />)}
        {l.consultas.map((s) => <i key={s} className="consulta" style={{ left: pos(s) }}>{!mini && <span>{s}</span>}</i>)}
      </div>
      {!mini && (
        <>
          <p className="legenda"><span><i className="consulta" />Consulta (semana)</span>{l.checkins && <span><i className="risco" />Check-in da semana</span>}</p>
          {marcos.length > 0 && <ul className="marcos">{marcos.map((m) => <li key={m.tipo} className={m.tipo}><small>Semana {m.semana}</small><b>{m.t}</b><span>{m.d}</span></li>)}</ul>}
        </>
      )}
    </div>
  );
}
