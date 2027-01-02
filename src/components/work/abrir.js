import { createContext, useContext } from 'react';

/** Abre o assistente ("O que aconteceu?") de qualquer tela: abrir({ inicial: 'texto', ouvir: true }). null = sem permissão. */
export const AssistenteContext = createContext(null);
export const useAssistente = () => useContext(AssistenteContext);
