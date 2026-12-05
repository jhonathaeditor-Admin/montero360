// Validações feitas também no navegador (o banco valida de novo ao salvar).
export const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');

export function cpfValido(c) {
  c = soDigitos(c);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    const d = ((s * 10) % 11) % 10;
    if (d !== Number(c[n])) return false;
  }
  return true;
}

export function cnpjValido(c) {
  c = soDigitos(c);
  if (!/^\d{14}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (base) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(c.slice(0, 12)) === Number(c[12]) && calc(c.slice(0, 13)) === Number(c[13]);
}

// Vazio é aceito (campo opcional); preenchido precisa ser CPF ou CNPJ válido.
export function docFiscalOk(t) {
  const d = soDigitos(t);
  if (!d) return true;
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

export const dataValida = (t) => !t || (/^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T12:00:00Z`)));
