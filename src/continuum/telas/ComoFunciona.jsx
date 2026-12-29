import React from 'react';
import { BLOCOS } from '../engine/plano';
import { Arcos, MenuGeral, Topo } from '../partes/base';

export default function ComoFunciona() {
  return (
    <>
      <Topo><MenuGeral atual="como-funciona" /></Topo>
      <main className="pagina estreita texto">
        <h1>Um plano é um tratamento, não um pacote</h1>
        <p>O paciente não compra consultas. Ele compra saber que pode contar com você até ficar bem. Quantas consultas? Quantas ele precisar. Se der uma crise, ele sabe o que fazer. E vocês fecham um trato sobre o que ele quer voltar a viver: quando pegar o neto no colo, sem dor, ele te manda uma foto.</p>
        <h2>São 7 blocos</h2>
        <p>Você responde a uma pergunta curta por vez: as patologias, quem é o paciente, o que entra no plano, e só no fim os números. É o desenho do produto; a técnica da consulta fica no roteiro, que o sistema escreve com as suas respostas. Pode pular, voltar e parar quando quiser: tudo fica salvo.</p>
        <ol className="blocos">{BLOCOS.map((b) => <li key={b.k}><b>{b.t}</b><span>{b.q}</span></li>)}</ol>
        <h2>O valor vem do problema que você resolve</h2>
        <p>Um paciente que está há 5 anos sem jogar bola não compra uma consulta: compra voltar para o campo. Por isso os blocos 1, 2 e 3 são os mais importantes: a patologia, o paciente e como o seu plano resolve. Na hora do investimento, fala o valor e espera.</p>
        <p>Os blocos de parceiros e custos mostram o que dá para tirar sem mexer no resultado. Valor percebido no máximo, custo no mínimo.</p>
        <h2>O preço tem como base uma conta</h2>
        <p>Somamos o seu tempo, os parceiros, os insumos e os impostos. Em cima do custo entra a margem, que é o seu lucro e a sua gordura para imprevisto. O plano ganha uma faixa: o valor do caso simples e o do caso complexo. Nunca dê desconto no plano.</p>
        <h2>De onde vêm as sugestões</h2>
        <p>O Continuum lê o que você já respondeu e propõe o próximo texto, com base no método e num repertório por especialidade. São pontos de partida: a decisão clínica é sempre sua. Ele também avisa quando uma frase promete cura ou dá garantia, o que a Resolução CFM 2.336/2023 não permite.</p>
        <h2>O que você leva no fim</h2>
        <p>Três entregáveis: o documento do plano explicado etapa por etapa, o roteiro da consulta e o checklist do que precisa estar resolvido para começar. Junto vêm a folha para entregar ao paciente, os números, um Raio-X com nota e um painel para acompanhar toda semana.</p>
        <Arcos />
        <div className="acoes"><a className="bt cheio" href="#/novo">Criar um plano</a><a className="bt" href="#/exemplo">Ver um plano pronto</a></div>
      </main>
    </>
  );
}
