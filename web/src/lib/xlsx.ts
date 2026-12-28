// A small Excel (.xlsx) writer: plain tables, one sheet each, with a bold header row, real dates
// and RM amounts. An .xlsx file is a zip of XML files; this writes just the parts Excel, Numbers
// and Google Sheets need, so no package is required.
import { crc32, deflateRawSync } from "node:zlib";

export type Cell = string | number | null;

export interface Column {
  title: string;
  /** in characters */
  width: number;
  /** date: "yyyy-mm-dd" text becomes a real date. money: two decimals. Default: text or a number */
  type?: "date" | "money";
}

export interface Sheet {
  /** up to 31 characters, without []:*?/\ */
  name: string;
  columns: Column[];
  rows: Cell[][];
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** positions in cellXfs below */
const STYLE = { header: 1, date: 2, money: 3 };
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/></numFmts>`
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';

function escape(s: string): string {
  // characters XML doesn't allow at all would make Excel call the file damaged
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 0 -> A, 26 -> AA */
export function columnName(i: number): string {
  return (i >= 26 ? columnName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
}

/** "2026-12-28" -> Excel's day number */
export function dateSerial(d: string): number | null {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN;
  return Number.isNaN(ms) ? null : ms / 86_400_000 + 25_569;
}

/** @param text puts a string in the shared table and returns its index */
function sheetXml(sheet: Sheet, text: (s: string) => number): string {
  const last = `${columnName(sheet.columns.length - 1)}${sheet.rows.length + 1}`;
  const str = (ref: string, s: string, style = 0) => `<c r="${ref}"${style ? ` s="${style}"` : ""} t="s"><v>${text(s)}</v></c>`;
  const cell = (v: Cell, col: number, row: number): string => {
    if (v === null || v === "") return "";
    const ref = `${columnName(col)}${row}`;
    const { type } = sheet.columns[col];
    const day = type === "date" && typeof v === "string" ? dateSerial(v) : null;
    if (day !== null) return `<c r="${ref}" s="${STYLE.date}"><v>${day}</v></c>`;
    if (typeof v === "string") return str(ref, v); // always text, so "=1+1" is never run as a formula
    return Number.isFinite(v) ? `<c r="${ref}"${type === "money" ? ` s="${STYLE.money}"` : ""}><v>${v}</v></c>` : "";
  };
  const header = sheet.columns.map((c, i) => str(`${columnName(i)}1`, c.title, STYLE.header)).join("");
  const rows = sheet.rows.map((r, n) => `<row r="${n + 2}">${r.map((v, i) => cell(v, i, n + 2)).join("")}</row>`).join("");
  return `${XML}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/>`
    // the header stays in view while scrolling
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols>`
    + `<sheetData><row r="1">${header}</row>${rows}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
}

function zip(files: [name: string, content: string][]): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content, "utf8");
    const data = deflateRawSync(raw);
    const file = Buffer.from(name, "utf8");
    // what both headers share: version, flags (UTF-8 names), deflate, time, date (1 Jan 1980), sums, sizes
    const info = Buffer.alloc(26);
    info.writeUInt16LE(20, 0);
    info.writeUInt16LE(0x0800, 2);
    info.writeUInt16LE(8, 4);
    info.writeUInt16LE(0x21, 8);
    info.writeUInt32LE(crc32(raw), 10);
    info.writeUInt32LE(data.length, 14);
    info.writeUInt32LE(raw.length, 18);
    info.writeUInt16LE(file.length, 22);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), info, file, data);
    const rest = Buffer.alloc(14); // comment, disk and attributes: all zero; then where the file starts
    rest.writeUInt32LE(offset, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), info, rest, file);
    offset += 30 + file.length + data.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

export function toXlsx(sheets: Sheet[]): Buffer {
  const strings = new Map<string, number>();
  const text = (s: string) => {
    const cut = s.slice(0, 32_767); // the most Excel allows in a cell
    if (!strings.has(cut)) strings.set(cut, strings.size);
    return strings.get(cut)!;
  };
  const pages = sheets.map((s) => sheetXml(s, text));
  const n = sheets.length;
  const each = (f: (i: number) => string) => sheets.map((_, i) => f(i + 1)).join("");
  return zip([
    ["[Content_Types].xml", `${XML}<Types xmlns="${PKG}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>`
      + each((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${TYPE}.worksheet+xml"/>`)
      + `<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}.sharedStrings+xml"/></Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>`
      + each((i) => `<sheet name="${escape(sheets[i - 1].name)}" sheetId="${i}" r:id="rId${i}"/>`) + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PKG}/relationships">`
      + each((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`)
      + `<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ["xl/sharedStrings.xml", `${XML}<sst xmlns="${MAIN}" uniqueCount="${strings.size}">`
      + [...strings.keys()].map((s) => `<si><t xml:space="preserve">${escape(s)}</t></si>`).join("") + "</sst>"],
    ...pages.map((xml, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
  ]);
}
