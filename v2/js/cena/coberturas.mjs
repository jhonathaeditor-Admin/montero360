// Fileiras de cobertura das vagas: as fileiras da planta, com as que o ensaio de drone mostra sob UMA cobertura
// contínua (dados.drone.cobertura_vagas.continuas, ex.: F03 a F14) unidas numa fileira só, de ponta a ponta. Usado pelo
// modelo (modelo/garagens.mjs: telha, terças, vigas, pilares) e pelas máscaras de seleção (unidades.mjs: oclusores e
// pilares) — a mesma lista dos dois lados, para os pilares baterem um a um. As vagas e a pintura seguem por fileira.
export function fileirasDaCobertura(dados) {
  const fileiras = dados.fileiras ?? [];
  const grupos = (dados.drone?.cobertura_vagas?.continuas ?? []).map((g) => fileiras.filter((f) => g.includes(f.id))).filter((fs) => fs.length > 1);
  const membro = new Set(grupos.flat().map((f) => f.id));
  return {
    grupos,
    fileiras: [...fileiras.filter((f) => !membro.has(f.id)), ...grupos.map((fs) => ({
      id: `${fs[0].id}-${fs.at(-1).id}`, orient: fs[0].orient,
      x0: Math.min(...fs.map((f) => f.x0)), x1: Math.max(...fs.map((f) => f.x1)), z0: Math.min(...fs.map((f) => f.z0)), z1: Math.max(...fs.map((f) => f.z1)) }))],
  };
}
