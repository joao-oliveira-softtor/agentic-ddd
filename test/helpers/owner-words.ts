// O que só o contexto dono da `biblioteca` pode dizer: as definições e os métodos que as implementam.
const OWNER_ONLY = [
  'impedidoem',
  'podesair',
  'suspens',
  'vencid',
  'validade',
  'cadastrovalidoate',
  'deconsulta',
  'de consulta',
  'restauro',
];

/** The owner-only words a text carries, whatever their case. */
export const ownerWords = (text: string) => {
  const lower = text.toLowerCase();
  return OWNER_ONLY.filter((word) => lower.includes(word));
};
