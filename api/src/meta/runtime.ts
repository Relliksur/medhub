// Contexto que as funções portadas (meta, sheetSync, lembretes) recebem.
// Tem o mesmo formato que elas já usavam na Base44 (asServiceRole + auth.me), então o código
// de negócio quase não mudou: só a ponta (de onde vêm o banco e o usuário).
export interface ServiceCtx {
  // cliente de entidades em papel de serviço (ignora RLS)
  asServiceRole: any;
  // usuário da sessão atual; lança erro se não houver sessão completa
  auth: { me: () => Promise<any> };
  // endereço público do app (fixo no servidor), usado para montar a URL do webhook
  appUrl: string;
}
