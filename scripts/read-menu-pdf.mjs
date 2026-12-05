// One-shot: extract text from the menu PDF (pdf-parse v2 API).
import { PDFParse } from 'pdf-parse';
import { readFileSync } from 'node:fs';

const buffer = readFileSync('C:/Users/augustine/Downloads/NANGOMA SAFARI LODGE MENU.pdf');
const parser = new PDFParse({ data: new Uint8Array(buffer) });
const result = await parser.getText();
console.log(result.text);
await parser.destroy();
