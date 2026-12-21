/** Ejemplo precargado para probar Excel Repair Text sin tener un archivo a mano. */
export const SAMPLE_FILE_NAME = 'ejemplo-excel-repair-text.csv';

export const SAMPLE_CSV = [
  'Código;Cliente;Importe;Descuento;Fecha;Unidades;Medida',
  '00123;Ana García;1.234,56 €;15 %;21/12/2026;3;1,234',
  '00456;Luis Pérez;(378,38);7,5 %;03/01/2027;12;2,500',
  '00789;María Ruiz;2.500,00 €;0 %;2027-02-14;1;0,750',
  '01010;Juan Sanz;98,40-;21 %;15 de marzo de 2027;7;3,125',
].join('\r\n');
