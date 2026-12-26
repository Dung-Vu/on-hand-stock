import { foldVietnamese } from './select';

export interface ItemNameParts {
  prefix: string;
  model: string;
  spec: string;
}

export interface TextPart {
  text: string;
  hit: boolean;
}

// Mã công ty, mã dòng hàng chung và danh từ loại hàng. Không liệt kê tên hãng, bộ sưu tập: repo công khai.
const CODES: ReadonlySet<string> = new Set(['ORD', 'BONARIO', 'PRINT', 'ROMAN']);
const TYPE_WORDS: ReadonlySet<string> = new Set(
  (
    'CHAIR,DINING CHAIR,ARMCHAIR,TABLE,DINING TABLE,COFFEE TABLE,SIDE TABLE,ARMREST TABLE,' +
    'CONSOLE TABLE,ACCESSORIES,SCENTED CANDLE,FLOORLAMP,FLOOR LAMP,TABLE LAMP,LAMP,PENDANT,RUG,BED,' +
    'DAYBED,OTTOMAN,SOFA,MINI SOFA,GỐI SOFA,KHUNG SOFA,BỌC SOFA,SHELF,PAINTING,MATTRESS'
  ).split(',')
);

const UNIT_LABELS: Readonly<Record<string, string>> = {
  m: 'Mét',
  m2: 'm²',
  Roll: 'Cuộn',
  cuộn: 'Cuộn',
  Units: 'Chiếc',
  Piece: 'Chiếc',
  Set: 'Bộ',
};

export function unitLabel(unit: string): string {
  return UNIT_LABELS[unit.normalize('NFC')] ?? unit;
}

// Mã viết tắt: tối đa 4 chữ hoa không dấu, dính liền gạch ngang. Đoạn chỉ còn số ngắn phía sau
// (kiểu "-300") thì chính nó mới là tên mẫu.
const SHORT_CODE = /^[A-Z]{1,4}-(?!\s|\d{1,3}(?![\dx]))/;

// Độ dài các đoạn mã đứng đầu tên, in nhạt. Không chắc thì để đậm: thà thừa còn hơn làm chìm tên mẫu.
function prefixLength(name: string): number {
  let start = /^\[[^\]]*\]\s*/.exec(name)?.[0].length ?? 0;
  let afterType = false;
  for (;;) {
    const rest = name.slice(start);
    const match = /^([^-(]+)-\s*(?=[^\s(])/.exec(rest);
    if (!match) return start;
    const word = (match[1] ?? '').trim().normalize('NFC').toUpperCase();
    // Qua danh từ loại hàng rồi thì đoạn kế là tên mẫu, dù ngắn và viết hoa.
    const isType = TYPE_WORDS.has(word);
    if (!isType && (afterType || !(CODES.has(word) || SHORT_CODE.test(rest)))) {
      return start;
    }
    afterType ||= isType;
    start += match[0].length;
  }
}

export function splitItemName(name: string): ItemNameParts {
  const start = prefixLength(name);
  const rest = name.slice(start);
  const specAt = rest.search(/\s*\(|[-\s]\d{5,}/);
  const end = specAt > 0 ? specAt : rest.length;
  return { prefix: name.slice(0, start), model: rest.slice(0, end), spec: rest.slice(end) };
}

// Bỏ dấu làm đổi độ dài chuỗi, nên phải nhớ mỗi ký tự đã bỏ dấu nằm ở đâu trong chuỗi gốc.
function markHits(source: string, tokens: readonly string[]): boolean[] {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let position = 0;
  for (const char of source) {
    const plain = foldVietnamese(char);
    const next = position + char.length;
    // Dấu rời (chuỗi NFD) không còn lại gì: gộp vào ký tự đứng trước để được tô cùng.
    if (!plain && ends.length > 0) ends[ends.length - 1] = next;
    for (let i = 0; i < plain.length; i++) {
      starts.push(position);
      ends.push(next);
    }
    folded += plain;
    position = next;
  }

  const hits = new Array<boolean>(source.length).fill(false);
  for (const token of tokens) {
    const needle = foldVietnamese(token);
    if (!needle) continue;
    for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + 1)) {
      hits.fill(true, starts[at], ends[at + needle.length - 1]);
    }
  }
  return hits;
}

export function highlightParts(
  text: string,
  tokens: readonly string[],
  offset = 0,
  full: string = text
): TextPart[] {
  const hits = markHits(full, tokens);
  const parts: TextPart[] = [];
  let from = 0;
  for (let i = 1; i <= text.length; i++) {
    const hit = hits[offset + from] === true;
    if (i < text.length && (hits[offset + i] === true) === hit) continue;
    parts.push({ text: text.slice(from, i), hit });
    from = i;
  }
  return parts;
}
