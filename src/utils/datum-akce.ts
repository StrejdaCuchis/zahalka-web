const formatPrazskehoDne = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dnesniDatumAkce(nyni = new Date()): Date {
  // Datum akce z frontmatteru je uložené jako půlnoc UTC.
  const prazskyDen = formatPrazskehoDne.format(nyni);
  return new Date(`${prazskyDen}T00:00:00Z`);
}
