// O desenho do plano: Canvas de 7 blocos (especificação 5.3) e a jornada em degraus.
import React from 'react';
import { BLOCOS, brl, brl2, calcular, num, perfilDe, tem } from '../engine/plano';
import { frentes } from '../engine/balanca';
import { frase, haTempo, lerFases, linhaDoTempo, semSemana } from '../engine/motor';

// O que cada bloco mostra: [rótulo, texto]. Só o que foi preenchido.
export function linhas(p, k) {
  const c = calcular(p);
  const L = (r, v, un = '') => (tem(v) ? [[r, `${frase(v)}${un}`]] : []);
  switch (k) {
    case 'paciente': return [...L('Patologia', p.pat.nome), ...L('', perfilDe(p)), ...L('Problema', p.problema.queixa), ...L('Convive com isso há', haTempo(p)), ...L('Deixou de', p.problema.deixou), ...L('A dor por trás', p.problema.dor), ...L('Quer de volta', p.paciente.desejo), ...L('Por que não resolveu antes', p.problema.porque), ...L('Seu diferencial', p.paciente.patologias), ...L('Também quer', p.paciente.objetivo2)];
    case 'plano': return [...L('Causas que trata', p.promessa.causas), ...L('O que ajuda', frentes(p).map(frase).join(', ')), ...L('Por que é diferente', p.promessa.diferente), ...L('Como resolve', p.promessa.como), ...L('O trato', p.promessa.frase), ...(lerFases(p).length ? [['Fases', lerFases(p).map((f) => f.nome).join(' → ')]] : []), ...L('Conte comigo', p.entre.conte), ...L('Primeira melhora', semSemana(p.jornada.micro)), ...p.pilha.itens.filter((i) => tem(i.ent)).map((i) => [frase(i.obs) || 'Item', frase(i.ent)])];
    case 'conexao': return [...L('Conexão', p.conexao.ponte), ...L('Perguntas', p.conexao.perguntas), ...L('Quem apresenta', p.ciclo.quem), ...L('Dois caminhos', p.conexao.caminhos), ...L('Analogia', p.conexao.analogias), ...L('Próxima fase', p.ciclo.renovacao), ...L('Indicação', p.ciclo.indicacao)];
    case 'receita': return [...(c.cons ? [['Faixa que você fala', `${brl(c.alvo)} a ${brl(c.X2)}`], ['Valor-alvo', brl(c.alvo)], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)]] : []), ...L('Pagamento', p.invest.pagamento), ...L('Contrato', p.invest.contrato), ...L('Primeiros pacientes', p.invest.primeiros)];
    case 'entregas': return [...L('Procedimentos', p.procs.filter((x) => tem(x.nome)).map((x) => `${frase(x.nome)}${num(x.qtd) > 1 ? ` (${x.qtd})` : ''}`).join(', ')), ...L('Check-in', [p.entre.quando, p.entre.canal].filter(tem).map(frase).join(', ')), ...L('Crise fora do horário', p.entre.intercorrencia), ...L('Como medir', p.metricas.scores), ...L('Alertas', p.metricas.alertas), ...L('Também entra', p.entregas.procedimentos)];
    case 'parceiros': return [...p.parceiros.filter((x) => tem(x.quem)).map((x) => [frase(x.quem), num(x.sessoes) ? (num(x.valor) ? `${x.sessoes} × ${brl(num(x.valor))}` : `${x.sessoes} ${num(x.sessoes) > 1 ? 'sessões' : 'sessão'}, valor a definir`) : 'sessões a definir']), ...L('Pagamento', p.parcPag)];
    case 'custos': return c.cons ? [['Seu tempo', brl(c.tempo)], ['Equipe', brl(c.vParceiros)], ['Procedimentos e materiais', brl(c.vInsumos)], ['Impostos', brl(c.impostos)], ['Sobra para você', brl(c.sobra)]] : [];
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

// A jornada: cada fase é um degrau mais alto que o anterior. Sem semana marcada: cada paciente tem
// o seu tempo, e o que ele precisa ver é o caminho e aonde quer chegar.
export function Jornada({ p, mini = false, paciente = false, soFases = false }) {
  const l = linhaDoTempo(p);
  if (!l.fases.length) return mini ? null : <p className="fraco">O caminho aparece aqui quando você escrever as fases, no bloco Plano.</p>;
  const marcos = l.marcos.filter((m) => !(paciente && m.tipo !== 'vitoria'));
  return (
    <div className={`jornada ${mini ? 'mini' : ''}`}>
      <ol className="degraus">
        {l.fases.map((f, i) => (
          <li key={i} style={{ '--h': (i + 1) / l.fases.length, '--i': i }}>
            <div className="degrau"><b>{f.nome}</b>{!mini && f.objetivo && <span>{f.objetivo}</span>}</div>
          </li>
        ))}
      </ol>
      {!mini && !soFases && marcos.length > 0 && <ul className="marcos">{marcos.map((m) => <li key={m.tipo} className={m.tipo}><b>{m.t}</b><span>{m.d}</span></li>)}</ul>}
    </div>
  );
}
