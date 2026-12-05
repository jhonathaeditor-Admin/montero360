// Estado da sessão (perfil vindo do banco; nunca do armazenamento local).
export const estado = { perfil: null };
export const ehSindico = () => estado.perfil?.papel === 'sindico';
export const papel = () => estado.perfil?.papel ?? null;
export const ROTULO_PAPEL = { sindico: 'Síndico', zeladora: 'Zeladora', portaria: 'Portaria' };
