import React from 'react';
import { BLOCOS } from '../engine/plano';
import { Arcos, MenuGeral, Topo } from '../partes/base';

export default function ComoFunciona() {
  return (
    <>
      <Topo><MenuGeral atual="como-funciona" /></Topo>
      <main className="pagina estreita texto">
        <h1>Um plano é um tratamento, não um pacote</h1>
        <p>Plano de acompanhamento é um resultado medido, com prazo, entregue por uma jornada simples, a um preço que o paciente daquele médico consegue pagar. O paciente ganha cuidado de verdade. Você ganha previsibilidade e tempo.</p>
        <h2>São 7 blocos</h2>
        <p>Você responde a uma pergunta por vez, do paciente até os custos. Pode pular, voltar e parar quando quiser: tudo fica salvo.</p>
        <ol className="blocos">{BLOCOS.map((b) => <li key={b.k}><b>{b.t}</b><span>{b.q}</span></li>)}</ol>
        <h2>O valor vem do problema que você resolve</h2>
        <p>Um paciente que está há 5 anos sem jogar bola não compra uma consulta: compra voltar para o campo. Por isso os blocos 1, 2 e 3 são os mais importantes. Você define bem o paciente, o problema dele, como o seu plano resolve, e faz a conexão. Na hora do investimento, fala o valor e espera.</p>
        <p>Os blocos de entrega, parceiros e custos fazem o contrário: mostram o que dá para tirar sem mexer no resultado. Valor percebido no máximo, custo no mínimo.</p>
        <h2>O preço sai da conta, não do chute</h2>
        <p>Somamos o seu tempo, os parceiros, os insumos e os impostos. O plano ganha uma faixa, do caso mais simples ao mais complexo. Na consulta você fala a faixa: começa perto de onde imagina que o plano dele vai ficar e termina perto dos seus planos mais caros. Para baixar o valor, tire um item do plano, nunca dê desconto no mesmo plano.</p>
        <h2>De onde vêm as sugestões</h2>
        <p>O Continuum lê o que você já respondeu e propõe o próximo texto, com base no método e num repertório por especialidade. São pontos de partida: a decisão clínica é sempre sua. Ele também avisa quando uma frase promete cura ou resultado garantido, o que a Resolução CFM 2.336/2023 não permite.</p>
        <h2>O que você leva no fim</h2>
        <p>O desenho do plano, a jornada semana a semana, uma folha para entregar ao paciente, os números, um Raio-X com nota, o roteiro da consulta e um painel para acompanhar toda semana.</p>
        <Arcos />
        <div className="acoes"><a className="bt cheio" href="#/novo">Criar um plano</a><a className="bt" href="#/exemplo">Ver um plano pronto</a></div>
      </main>
    </>
  );
}
