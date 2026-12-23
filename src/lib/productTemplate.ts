import { Workbook, type Worksheet } from 'exceljs';

const headers = ['Product Name', 'Price', 'Category', 'SKU', 'Company', 'Stock',
  'Reorder Level', 'Expiry Date', 'Active', 'Subcategory', 'Description'];

function formatSheet(sheet: Worksheet, widths: number[]) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  widths.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });
  const header = sheet.getRow(1);
  header.height = 28;
  header.eachCell((cell, column) => {
    const color = sheet.name !== 'Products' ? 'FFD6EDE2'
      : column <= 3 ? 'FFFDE1DD' : column <= 5 ? 'FFFFEDBE' : 'FFE2EEFC';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    cell.font = { bold: true, color: { argb: 'FF19302B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
}

// Generate inside the signed-in browser. Never publish the supplier list in public/.
export async function buildProductTemplate(categories: string[], companies: string[]) {
  const book = new Workbook();
  const products = book.addWorksheet('Products');
  const guide = book.addWorksheet('Instructions');
  const examples = book.addWorksheet('Examples');
  const lists = book.addWorksheet('Options', { state: 'hidden' });
  const widths = [34, 16, 30, 20, 40, 14, 22, 20, 14, 26, 42];
  for (const sheet of [products, examples]) {
    sheet.addRow(headers);
    formatSheet(sheet, widths);
    sheet.getColumn('B').numFmt = '0.00';
    sheet.getColumn('D').numFmt = '@';
    sheet.getColumn('H').numFmt = 'yyyy-mm-dd';
  }
  products.autoFilter = 'A1:K101';
  function addOptions(column: string, name: string, values: string[]) {
    const names = [...new Set(values.map(v => v.trim()).filter(Boolean))];
    if (!names.length) throw new Error('No active ' + name.toLowerCase() + ' found. Add one before downloading.');
    lists.getColumn(column).values = names;
    book.definedNames.add('Options!$' + column + '$1:$' + column + '$' + names.length, name);
  }
  addOptions('A', 'Categories', categories);
  addOptions('B', 'Companies', companies);
  for (const [column, source] of [['C','Categories'], ['E','Companies'], ['I','"Yes,No"']]) {
    for (let row = 2; row <= 101; row++) {
      products.getCell(column + row).dataValidation = {
        type: 'list', allowBlank: true, formulae: [source],
        showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Select a listed option',
        error: 'Choose from the dropdown. Download a fresh template for newly added options.',
      };
    }
  }
  guide.addRows([
    ['Product entry', 'When to fill', 'Instructions'],
    ['A   Product Name','Required','Use the full product name and pack size. Enter one product per row on Products.'],
    ['B   Price','Required','Enter the unit price in rupees with up to two decimal places.'],
    ['C   Category','Required','Choose a category from the dropdown.'],
    ['D   SKU','Optional with company','Leave blank to generate a unique SKU for the selected company on import.'],
    ['E   Company','Required if D is blank','Select the company from the dropdown. You can skip this if you enter a unique SKU.'],
    ['F   Stock','Optional','Enter stock on hand, with up to two decimal places. Blank means 0.'],
    ['G   Reorder Level','Optional','Enter the low stock threshold as a whole number. Blank means 5.'],
    ['H   Expiry Date','Optional','Use YYYY-MM-DD. Leave blank when unknown.'],
    ['I    Active','Optional','Choose Yes or No. Blank means Yes.'],
    ['J   Subcategory','Optional','Enter a subgroup if needed.'],
    ['K   Description','Optional','Add a short description if needed.'],
    [],
    ['Dropdowns','Rows 2 to 101','Download a new template after adding companies or categories in the admin panel.'],
    ['Import','Products > Import Excel','Review the preview. Keep existing products on Skip unless you intend to replace them.'],
  ]);
  formatSheet(guide, [28, 32, 100]);
  guide.eachRow(row => { row.height = 24; });
  examples.addRow(['Sample product 100 g',450,categories[0],null,companies[0]]);
  examples.addRow(['Sample product 50 ml',275.50,categories[0],'DEMO-001',null,20,5,null,'Yes']);
  return book.xlsx.writeBuffer();
}
