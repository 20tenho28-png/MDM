/* Um .xlsx mínimo, feito em tempo de execução com dados inventados (zip com deflate ou «stored», textos partilhados e
   inline, números), para as suites que carregam Excel na página (registo-importar, registo-controlo). */
import zlib from 'node:zlib';

const TAB_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TAB_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(entradas) { // entradas: [{nome, dados: Buffer, guardado?: boolean}]
  const locais = [], centrais = []; let desloca = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome), crc = crc32(e.dados), metodo = e.guardado ? 0 : 8;
    const dados = e.guardado ? e.dados : zlib.deflateRawSync(e.dados);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(metodo, 8);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(dados.length, 18); l.writeUInt32LE(e.dados.length, 22); l.writeUInt16LE(nome.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(metodo, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(dados.length, 20); c.writeUInt32LE(e.dados.length, 24); c.writeUInt16LE(nome.length, 28); c.writeUInt32LE(desloca, 42);
    locais.push(l, nome, dados); centrais.push(c, nome); desloca += 30 + nome.length + dados.length;
  }
  const cd = Buffer.concat(centrais), fimCd = Buffer.alloc(22);
  fimCd.writeUInt32LE(0x06054b50, 0); fimCd.writeUInt16LE(entradas.length, 8); fimCd.writeUInt16LE(entradas.length, 10); fimCd.writeUInt32LE(cd.length, 12); fimCd.writeUInt32LE(desloca, 16);
  return Buffer.concat([...locais, cd, fimCd]);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const letra = (i) => String.fromCharCode(65 + i);
// Célula: texto (partilhado), número, {inline: texto}, ou null (vazia).
export function xlsx(folhas) {
  const partilhadas = [], indice = new Map();
  const sst = (s) => { if (!indice.has(s)) { indice.set(s, partilhadas.length); partilhadas.push(s); } return indice.get(s); };
  const xmlFolhas = folhas.map((f) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    f.linhas.map((linha, i) => `<row r="${i + 1}">` + linha.map((c, j) => {
      if (c == null) return '';
      const ref = letra(j) + (i + 1);
      if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
      if (c && c.inline != null) return `<c r="${ref}" t="inlineStr"><is><t>${esc(c.inline)}</t></is></c>`;
      return `<c r="${ref}" t="s"><v>${sst(c)}</v></c>`;
    }).join('') + '</row>').join('') + '</sheetData></worksheet>');
  const entradas = [
    { nome: '[Content_Types].xml', dados: Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'), guardado: true },
    { nome: 'xl/workbook.xml', guardado: true, dados: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      folhas.map((f, i) => `<sheet name="${esc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>') },
    { nome: 'xl/_rels/workbook.xml.rels', dados: Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      folhas.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`) },
    ...xmlFolhas.map((x, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dados: Buffer.from(x) })),
  ];
  entradas.push({ nome: 'xl/sharedStrings.xml', dados: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    partilhadas.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('') + '</sst>') });
  return zip(entradas);
}
// Número de série do Excel de uma data AAAA-MM-DD.
export const serie = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000);
