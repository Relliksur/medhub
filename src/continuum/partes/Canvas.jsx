// O desenho do plano: Canvas de 7 blocos (especificação 5.3) e a jornada em degraus.
import React from 'react';
import { BLOCOS, brl, brl2, calcular, dec1, num, perfilDe, tem } from '../engine/plano';
import { causasDe } from '../engine/balanca';
import { criseFala, frase, haTempo, lerFases, linhaDoTempo, semSemana } from '../engine/motor';

// O que cada bloco mostra: [rótulo, texto]. Só o que foi preenchido.
export function linhas(p, k) {
  const c = calcular(p);
  const L = (r, v, un = '') => (tem(v) ? [[r, `${frase(v)}${un}`]] : []);
  switch (k) {
    case 'patologia': return [...L('Trata', p.pats.filter(tem).join(', ')), ...L('Por que com você', p.paciente.patologias)];
    case 'paciente': return [...L('', p.paciente.quem || perfilDe(p)), ...L('Problema', p.problema.queixa), ...L('Há quanto tempo', haTempo(p)), ...L('Já tentou', p.problema.tentou), ...L('O que faltou', p.problema.porque), ...L('Deixou de viver', p.problema.deixou), ...L('Medo', p.problema.dor), ...L('O que mais quer', p.paciente.desejo)];
    case 'plano': return [...(p.done.plano || p.passo.plano || tem(p.promessa.nome) ? [['Duração', `${p.jornada.meses} ${num(p.jornada.meses) > 1 ? 'meses' : 'mês'}`]] : []), ...L('Nome', p.promessa.nome), ...L('O trato', p.promessa.frase), ...L('O que trata', causasDe(p).join(', ')), ...L('Como explica', p.promessa.como), ...(lerFases(p).length ? [['Caminho', lerFases(p).map((f) => f.nome).join(' → ')]] : []), ...L('Melhora primeiro', semSemana(p.jornada.micro)), ...L('Quando acaba', p.ciclo.renovacao)];
    case 'entregas': return [...L('Inclui', p.entregas.inclui.split('\n').map((x) => frase(x.split(':')[0])).filter(Boolean).join(', ')), ...L('Canal', [p.entre.canal, p.entre.horario].filter(tem).map(frase).join(', ')), ...L('Check-in', [p.entre.quem, p.entre.quando].filter(tem).map(frase).join(', ')), ...L('Mensagem, ligação e emergência', criseFala(p))];
    case 'parceiros': return [...L('Caso simples', p.trat.simples), ...L('Caso complexo', p.trat.complexo), ...p.procs.filter((x) => tem(x.nome)).map((x) => ['Procedimento', frase(x.nome)]), ...p.parceiros.filter((x) => tem(x.quem)).map((x) => { const a = num(x.sessoes); const b = tem(x.sessoesC) ? num(x.sessoesC) : a; return [frase(x.quem), a || b ? `${a === b ? a : `${a} a ${b}`} ${b > 1 ? 'sessões' : 'sessão'}${num(x.valor) ? `, ${brl(num(x.valor))} cada` : ', valor a definir'}` : 'sessões a definir']; }), ...L('Pagamento', p.parcPag)];
    case 'custos': return c.cons ? [['Seu honorário', brl(c.tempo)], ...(c.vParceiros ? [['Equipe', brl(c.vParceiros)]] : []), ...(c.vProcs ? [['Procedimentos', brl(c.vProcs)]] : []), ...p.custos.filter((x) => tem(x.nome)).map((x) => [frase(x.nome), num(x.valor) || !num(x.valorC) ? brl(num(x.valor)) : `${brl(num(x.valorC))} no complexo`]), ['Total', c.pisoC > c.piso ? `${brl(c.piso)} a ${brl(c.pisoC)}` : brl(c.piso)]] : [];
    case 'receita': return c.cons ? [['Valor do plano', `${brl(c.alvo)} a ${brl(c.X2)}`], ['Margem', `${dec1(num(p.calc.margem))}%`], ['Sobra além do honorário', brl(c.margem)], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)]] : [];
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
