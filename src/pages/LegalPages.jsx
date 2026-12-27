import React from "react";
import { Link } from "react-router-dom";
import { Stethoscope } from "lucide-react";

// Páginas públicas exigidas pela Meta para publicar o app de integração (WhatsApp, Messenger,
// Instagram): Política de Privacidade, Termos de Serviço e instruções de exclusão de dados.
// Texto genérico de partida — a empresa deve revisá-lo com seu jurídico/encarregado de dados (LGPD).

function Shell({ title, updated, children }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center"><Stethoscope className="w-5 h-5 text-primary-foreground" /></div>
            <span className="font-heading font-semibold text-lg">RubroCRM</span>
          </div>
          <nav className="flex gap-4 text-sm text-muted-foreground">
            <Link to="/privacidade" className="hover:text-foreground">Privacidade</Link>
            <Link to="/termos" className="hover:text-foreground">Termos</Link>
          </nav>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-10 space-y-6 text-sm leading-relaxed">
        <div>
          <h1 className="text-3xl font-heading font-semibold">{title}</h1>
          <p className="text-muted-foreground mt-1">Última atualização: {updated}</p>
        </div>
        {children}
      </main>
    </div>
  );
}

const H = ({ children, id }) => <h2 id={id} className="text-lg font-heading font-semibold pt-2">{children}</h2>;

export function PrivacyPolicy() {
  return (
    <Shell title="Política de Privacidade" updated="24 de outubro de 2026">
      <p>
        Esta política explica como os dados pessoais são tratados no <b>RubroCRM</b>, sistema de gestão e atendimento usado por clínicas e empresas de saúde,
        inclusive quando você conversa com uma dessas empresas pelo <b>WhatsApp, Messenger do Facebook ou Direct do Instagram</b>.
      </p>
      <H>1. Quem é responsável pelos dados</H>
      <p>
        Cada empresa que usa o RubroCRM é a controladora dos dados dos seus próprios contatos e pacientes. O RubroCRM atua como operador, tratando os dados
        conforme as instruções da empresa e a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
      </p>
      <H>2. Quais dados são tratados</H>
      <ul className="list-disc pl-5 space-y-1">
        <li>Dados de contato que você fornece: nome, telefone, e-mail e nome de usuário no Instagram.</li>
        <li>Mensagens, imagens, áudios, vídeos e documentos que você envia ao canal de atendimento da empresa, com data e hora.</li>
        <li>Identificadores técnicos fornecidos pela Meta para entregar a conversa (por exemplo, número do WhatsApp e identificador da conta no Messenger ou Instagram) e nome de perfil público.</li>
        <li>Informações de atendimento registradas pela equipe (histórico, responsável, etapa no funil).</li>
      </ul>
      <H>3. Para que usamos</H>
      <ul className="list-disc pl-5 space-y-1">
        <li>Responder suas mensagens e prestar o atendimento solicitado, incluindo agendamentos.</li>
        <li>Organizar o relacionamento com a empresa (cadastro, histórico e acompanhamento).</li>
        <li>Cumprir obrigações legais e proteger direitos em caso de necessidade.</li>
      </ul>
      <H>4. Compartilhamento</H>
      <p>
        As mensagens trafegam pela plataforma da Meta (WhatsApp, Messenger e Instagram), que possui suas próprias políticas de privacidade. Os dados são armazenados
        em provedores de infraestrutura contratados pelo RubroCRM e não são vendidos. Podem ser compartilhados com autoridades quando exigido por lei.
      </p>
      <H>5. Segurança e retenção</H>
      <p>
        Adotamos controle de acesso por empresa e por função, armazenamento privado de arquivos e conferência da autenticidade das mensagens recebidas.
        Os dados são mantidos pelo tempo necessário para o atendimento e para cumprir obrigações legais (inclusive as de prontuário, quando aplicáveis) e depois são eliminados ou anonimizados.
      </p>
      <H>6. Seus direitos</H>
      <p>
        Você pode solicitar confirmação de tratamento, acesso, correção, anonimização, portabilidade, eliminação e informações sobre compartilhamento,
        além de revogar consentimentos, nos termos do art. 18 da LGPD. Para exercer seus direitos, fale diretamente com a empresa que atendeu você.
      </p>
      <H id="exclusao-de-dados">7. Como solicitar a exclusão dos seus dados</H>
      <ol className="list-decimal pl-5 space-y-1">
        <li>Envie uma mensagem à empresa, pelo mesmo canal em que foi atendido(a) (WhatsApp, Messenger ou Instagram) ou por outro contato oficial dela, pedindo a exclusão dos seus dados e informando seu nome e telefone ou usuário.</li>
        <li>A empresa confirmará sua identidade e removerá suas conversas e seu cadastro do sistema, salvo o que precisar ser mantido por obrigação legal.</li>
        <li>Você também pode remover o aplicativo da sua conta do Facebook ou Instagram em Configurações → Aplicativos e sites, o que interrompe novas trocas de dados por meio dele.</li>
      </ol>
      <H>8. Alterações</H>
      <p>Podemos atualizar esta política. A data da última atualização fica sempre no topo desta página.</p>
    </Shell>
  );
}

export function Terms() {
  return (
    <Shell title="Termos de Serviço" updated="24 de outubro de 2026">
      <p>
        Estes termos regem o uso do <b>RubroCRM</b> pelas empresas contratantes e, no que couber, a conversa com elas pelos canais de atendimento integrados (WhatsApp, Messenger e Instagram).
      </p>
      <H>1. O serviço</H>
      <p>O RubroCRM é um sistema de gestão que reúne CRM, agenda, prontuário, financeiro e atendimento por mensagens em um só lugar.</p>
      <H>2. Uso adequado</H>
      <ul className="list-disc pl-5 space-y-1">
        <li>A empresa é responsável pelo conteúdo que envia e por ter base legal (como o consentimento) para contatar seus clientes e pacientes.</li>
        <li>É proibido usar o serviço para spam, mensagens enganosas, conteúdo ilegal ou que viole as políticas do WhatsApp, do Messenger e do Instagram.</li>
        <li>O acesso é pessoal e protegido por login; cada usuário deve manter suas credenciais em sigilo.</li>
      </ul>
      <H>3. Canais da Meta</H>
      <p>
        O envio e o recebimento de mensagens dependem da plataforma da Meta e estão sujeitos às regras dela, como a janela de 24 horas para respostas livres,
        modelos de mensagem aprovados e limites de envio. A Meta pode suspender ou restringir contas sem aviso, e o RubroCRM não responde por essas decisões.
      </p>
      <H>4. Disponibilidade</H>
      <p>Buscamos manter o serviço disponível, mas ele pode ficar indisponível por manutenção ou por falhas de terceiros (infraestrutura e Meta).</p>
      <H>5. Dados pessoais</H>
      <p>O tratamento de dados pessoais segue a <Link to="/privacidade" className="text-primary hover:underline">Política de Privacidade</Link>.</p>
      <H>6. Alterações e contato</H>
      <p>Estes termos podem ser atualizados; a data da última revisão fica no topo da página. Dúvidas devem ser enviadas à empresa responsável pelo seu atendimento.</p>
    </Shell>
  );
}
