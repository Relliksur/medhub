import React from 'react';

const UserNotRegisteredError = () => {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background px-4">
      <div className="max-w-md w-full p-8 bg-card rounded-2xl shadow-sm border border-border">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-2xl bg-warning/20">
            <svg className="w-8 h-8 text-warning" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground mb-4">Acesso restrito</h1>
          <p className="text-muted-foreground mb-8">
            Você não está cadastrado para usar este sistema. Fale com o administrador para solicitar acesso.
          </p>
          <div className="p-4 bg-muted/50 rounded-md text-sm text-muted-foreground text-left">
            <p>Se você acha que isso é um engano, pode:</p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>Confirmar que entrou com a conta correta</li>
              <li>Falar com o administrador para pedir acesso</li>
              <li>Sair e entrar novamente</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserNotRegisteredError;
