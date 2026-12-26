import * as cheerio from 'cheerio';

export class GimmerstaError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = 'UPSTREAM_ERROR', status = 503) {
    super(message);
    this.name = 'GimmerstaError';
    this.code = code;
    this.status = status;
  }
}

export type GimmerstaLookup = { id: string } | { article: string };

export interface GimmerstaBatch {
  batch: string;
  rolls: number | null;
}

export interface GimmerstaStockResult {
  article: string;
  name: string;
  collection: string;
  status: 'in_stock' | 'on_demand';
  rolls: number | null;
  batches: GimmerstaBatch[];
  productionMessage: string | null;
  imageUrl: string | null;
  productUrl: string;
  checkedAt: string;
}

// Chỉ nhận mã sản phẩm, ID số hoặc đúng link chi tiết trên partner.gimmersta.com để tránh SSRF
export function parseLookup(value: unknown): GimmerstaLookup | null {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  const url = /^https:\/\/partner\.gimmersta\.com\/products\/(\d{1,10})\/?$/.exec(input);
  if (url) return { id: url[1] };
  if (/^\d{1,10}$/.test(input)) return { id: input };
  if (/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(input)) return { article: input };
  return null;
}

export function parseProduct(
  html: string,
  url: string,
  expectedArticle?: string
): GimmerstaStockResult {
  const $ = cheerio.load(html);
  const main = $('main');
  const fields = new Map<string, string>();
  main.find('dt').each((_, element) => {
    const label = $(element).text().trim();
    fields.set(label, $(element).next('dd').text().trim());
  });

  const article = fields.get('Article No');
  if (!article || (expectedArticle && article.toLowerCase() !== expectedArticle.toLowerCase())) {
    throw new GimmerstaError('Không tìm thấy mã sản phẩm trên Gimmersta', 'PRODUCT_NOT_FOUND', 404);
  }

  const stockSection = main.find('#batch').first();
  const stockLabel = main
    .find('dt')
    .filter((_, e) => $(e).text().trim() === 'Stock / Batch')
    .first();

  let status: 'in_stock' | 'on_demand';
  let rolls: number | null = null;
  let batches: GimmerstaBatch[] = [];

  if (stockSection.length) {
    const options = stockSection.find('option').toArray();
    const auto = options.find(e => $(e).attr('value') === 'auto');
    const match = auto && /max\s+([\d,]+)\s+Rolls?\b/i.exec($(auto).text().replace(/\s+/g, ' '));
    if (!match) {
      throw new GimmerstaError('Không đọc được số cuộn từ Gimmersta', 'UPSTREAM_UNCLASSIFIED', 502);
    }
    rolls = Number(match[1].replace(/,/g, ''));
    status = 'in_stock';
    batches = options
      .filter(e => $(e).attr('value') !== 'auto')
      .map(e => {
        const text = $(e).text().replace(/\s+/g, ' ').trim();
        const quantity = /:\s*([\d,]+)\s+Rolls?\b/i.exec(text);
        return {
          batch: $(e).attr('value') || '',
          rolls: quantity ? Number(quantity[1].replace(/,/g, '')) : null,
        };
      })
      .filter(b => /^[a-zA-Z0-9._-]{1,60}$/.test(b.batch));
  } else {
    const text = stockLabel.next('dd').text().replace(/\s+/g, ' ').trim();
    if (!/^Produced on demand in 2-3 days$/i.test(text)) {
      throw new GimmerstaError(
        'Không xác định được trạng thái sản phẩm từ Gimmersta',
        'UPSTREAM_UNCLASSIFIED',
        502
      );
    }
    status = 'on_demand';
  }

  const image = main
    .find('img[src*="res.cloudinary.com/gimmersta-wallpaper/"]')
    .first()
    .attr('src');

  return {
    article,
    name: fields.get('Product Name') || '',
    collection: fields.get('Collection Name') || '',
    status,
    rolls,
    batches,
    productionMessage: status === 'on_demand' ? 'Produced on demand in 2-3 days' : null,
    imageUrl:
      image && /^https:\/\/res\.cloudinary\.com\/gimmersta-wallpaper\//.test(image) ? image : null,
    productUrl: url,
    checkedAt: new Date().toISOString(),
  };
}
