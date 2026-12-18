const headers = [
  'Sale Ref',
  'Date',
  'Patient Name',
  'Payment Mode',
  'Status',
  'Pending (Rs)',
  'Medicine or SKU',
  'Qty',
  'Unit Price (Rs)',
  'Therapy (Rs)',
  'Discount (Rs)',
  'Notes',
];

export async function readSales(buffer: ArrayBuffer) {
  if (
    buffer.byteLength > 2_000_000 ||
    new DataView(buffer).getUint16(0) !== 0x504b
  )
    throw new Error('Choose an Excel .xlsx file up to 2 MB.');
  const xlsx = await import('xlsx');
  const book = xlsx.read(buffer, {
    type: 'array',
    sheets: ['Sales'],
    cellHTML: false,
    cellText: false,
  });
  const sheet = book.Sheets.Sales;
  if (
    !sheet?.['!ref'] ||
    headers.some(
      (name, c) => sheet[xlsx.utils.encode_cell({ r: 0, c })]?.v !== name,
    )
  )
    throw new Error(
      'Use the Sales sheet and keep the template headers in order.',
    );
  const rows = new Map<number, string[]>();
  for (const address of Object.keys(sheet)) {
    if (address.startsWith('!')) continue;
    const cell = sheet[address];
    if (cell.f || cell.t === 'e')
      throw new Error(
        'Replace formulas and errors with values at ' + address + '.',
      );
    if (cell.v == null || !String(cell.v).trim()) continue;
    const { r, c } = xlsx.utils.decode_cell(address);
    if (c >= headers.length)
      throw new Error('Unexpected column at ' + address + '.');
    if (!r) continue;
    if (!rows.has(r)) rows.set(r, Array(headers.length).fill(''));
    let value = String(cell.v).trim();
    if (c === 1 && typeof cell.v === 'number') {
      const serial =
        Math.floor(cell.v) + (book.Workbook?.WBProps?.date1904 ? 1462 : 0);
      if (!Number.isInteger(serial) || serial < 61 || serial > 2958465)
        throw new Error('Check the date at ' + address + '.');
      value = new Date(Date.UTC(1899, 11, 30) + serial * 86400000)
        .toISOString()
        .slice(0, 10);
    }
    rows.get(r)![c] = value;
  }
  if (!rows.size || rows.size > 200)
    throw new Error('Fill in 1 to 200 rows on Sales. Examples are ignored.');
  const data = [...rows]
    .sort(([a], [b]) => a - b)
    .map(([r, values]) => [String(r + 1), ...values]);
  if (new TextEncoder().encode(JSON.stringify(data)).length > 98000)
    throw new Error(
      'Split this file into smaller batches to include all notes.',
    );
  return data;
}
