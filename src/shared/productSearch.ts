import type { Product } from './types';

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'untracked';
export type ProductMatchKind = 'all' | 'exact' | 'prefix' | 'word' | 'contains' | 'similar';

export interface ProductStockInfo {
  status: StockStatus;
  label: string;
  stockQty: number | null;
  unit: string;
}

export interface ProductMatch {
  product: Product;
  score: number;
  matchKind: ProductMatchKind;
  stock: ProductStockInfo;
}

export interface ProductPrediction {
  product: Product;
  fullName: string;
  inlineSuffix: string;
  matchKind: ProductMatchKind;
  stock: ProductStockInfo;
}

export interface ProductSearchResult {
  query: string;
  matches: ProductMatch[];
  exactMatch: ProductMatch | null;
  inStockMatches: ProductMatch[];
  prediction: ProductPrediction | null;
}

/** Computes stock status badge and label for a catalog product. */
export function getProductStockInfo(product: Product): ProductStockInfo {
  const unit = product.unit || 'pcs';
  const qty = product.stockQty;

  if (qty === null || qty === undefined) {
    return { status: 'untracked', label: 'Catalog item', stockQty: null, unit };
  }
  if (qty <= 0) {
    return { status: 'out_of_stock', label: `Out of stock (0 ${unit})`, stockQty: qty, unit };
  }
  if (qty <= product.lowStockThreshold) {
    return { status: 'low_stock', label: `Low stock: ${qty} ${unit}`, stockQty: qty, unit };
  }
  return { status: 'in_stock', label: `In stock: ${qty} ${unit}`, stockQty: qty, unit };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s/\-_(),]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Bounded Levenshtein edit distance with early abort above maxDist. */
function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) prev[j] = j;

  for (let i = 1; i < rows; i += 1) {
    const curr = new Array<number>(cols);
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev = curr;
  }
  return prev[cols - 1];
}

function isOrderedWordSubsequence(queryWord: string, targetWord: string): boolean {
  if (queryWord.length < 3 || targetWord.length < queryWord.length) return false;
  if (queryWord[0] !== targetWord[0]) return false;
  let qi = 0;
  for (let ti = 0; ti < targetWord.length && qi < queryWord.length; ti += 1) {
    if (targetWord[ti] === queryWord[qi]) qi += 1;
  }
  return qi === queryWord.length;
}

function scoreTokenAgainstWords(token: string, words: string[]): number {
  let best = 0;
  for (const word of words) {
    if (word === token) return 100;
    if (word.startsWith(token)) {
      best = Math.max(best, 85);
      continue;
    }
    if (token.length >= 2 && word.includes(token)) {
      best = Math.max(best, 70);
      continue;
    }
    if (token.length < 3) continue;

    if (isOrderedWordSubsequence(token, word)) {
      best = Math.max(best, 52);
    }

    const maxEdits = token.length <= 4 ? 1 : 2;
    const distFull = boundedLevenshtein(token, word, maxEdits);
    const prefix = word.length > token.length ? word.slice(0, token.length) : word;
    const distPrefix = boundedLevenshtein(token, prefix, maxEdits);
    const minDist = Math.min(distFull, distPrefix);
    if (minDist <= maxEdits) {
      best = Math.max(best, 58 - minDist * 14);
    }
  }
  return best;
}

function scoreProduct(q: string, qTokens: string[], p: Product): { score: number; matchKind: ProductMatchKind } {
  const name = p.name.toLowerCase();
  const sku = (p.sku || '').toLowerCase();
  const cat = (p.category || '').toLowerCase();
  const hsn = (p.hsnCode || '').toLowerCase();
  const compactQuery = q.replace(/\s+/g, '');
  const compactName = name.replace(/\s+/g, '');

  if (name === q || (sku && sku === q)) return { score: 1000, matchKind: 'exact' };
  if (name.startsWith(q)) return { score: 880, matchKind: 'prefix' };

  const words = tokenize(`${p.name} ${p.sku} ${p.category}`);
  const nameWords = tokenize(p.name);

  if (nameWords.some((w) => w.startsWith(q))) return { score: 780, matchKind: 'word' };

  if (qTokens.length > 0) {
    const tokenScores = qTokens.map((t) => scoreTokenAgainstWords(t, words));
    if (tokenScores.every((s) => s >= 70)) {
      const avg = tokenScores.reduce((a, b) => a + b, 0) / tokenScores.length;
      return { score: Math.round(640 + avg), matchKind: 'word' };
    }
    if (q.length >= 2 && (name.includes(q) || sku.includes(q) || cat.includes(q) || hsn.includes(q))) {
      return { score: 560, matchKind: 'contains' };
    }
    if (compactQuery.length >= 3 && compactName.includes(compactQuery)) {
      return { score: 500, matchKind: 'similar' };
    }
    if (q.length >= 3 && tokenScores.every((s) => s >= 30)) {
      const avg = tokenScores.reduce((a, b) => a + b, 0) / tokenScores.length;
      return { score: Math.round(320 + avg * 2), matchKind: 'similar' };
    }
    if (qTokens.length > 1) {
      const strongHits = tokenScores.filter((s) => s >= 50);
      if (strongHits.length > 0 && strongHits.length >= Math.ceil(qTokens.length / 2)) {
        return { score: 260 + strongHits.length * 40, matchKind: 'similar' };
      }
    }
  }

  return { score: 0, matchKind: 'similar' };
}

/** Ranks catalog products with prefix, word, substring, and typo-tolerant similarity matching. */
export function searchProductsWithPrediction(
  rawQuery: string,
  products: Product[],
): ProductSearchResult {
  const q = rawQuery.trim().toLowerCase();

  if (!q) {
    const allMatches: ProductMatch[] = [...products]
      .sort((a, b) => {
        const aAvail = a.stockQty === null || a.stockQty > 0 ? 1 : 0;
        const bAvail = b.stockQty === null || b.stockQty > 0 ? 1 : 0;
        if (aAvail !== bAvail) return bAvail - aAvail;
        return a.name.localeCompare(b.name);
      })
      .map((product) => ({
        product,
        score: 0,
        matchKind: 'all',
        stock: getProductStockInfo(product),
      }));
    return {
      query: rawQuery,
      matches: allMatches,
      exactMatch: null,
      inStockMatches: allMatches.filter((m) => m.stock.status !== 'out_of_stock'),
      prediction: null,
    };
  }

  const qTokens = tokenize(q);
  const scored: ProductMatch[] = [];

  for (const product of products) {
    const { score, matchKind } = scoreProduct(q, qTokens, product);
    if (score <= 0) continue;
    const stock = getProductStockInfo(product);
    const stockBonus = stock.status === 'in_stock' ? 8 : stock.status === 'low_stock' ? 4 : 0;
    scored.push({
      product,
      score: score + stockBonus,
      matchKind,
      stock,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.product.name.localeCompare(b.product.name);
  });

  const top = scored[0] ?? null;
  let prediction: ProductPrediction | null = null;

  if (top) {
    const lowerRaw = rawQuery.toLowerCase();
    const inlineSuffix =
      lowerRaw.length > 0 && top.product.name.toLowerCase().startsWith(lowerRaw)
        ? top.product.name.slice(rawQuery.length)
        : '';

    prediction = {
      product: top.product,
      fullName: top.product.name,
      inlineSuffix,
      matchKind: top.matchKind,
      stock: top.stock,
    };
  }

  return {
    query: rawQuery,
    matches: scored,
    exactMatch: scored.find((m) => m.matchKind === 'exact') ?? null,
    inStockMatches: scored.filter((m) => m.stock.status !== 'out_of_stock'),
    prediction,
  };
}
