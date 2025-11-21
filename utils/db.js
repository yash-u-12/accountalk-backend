const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'store.json');

const defaultState = {
  products: [],
  sales: [],
  meta: {
    lastProductId: 0,
    lastSaleId: 0,
    bestProductsByDate: {}
  }
};

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let state = defaultState;

function load() {
  try {
    if (fs.existsSync(dbPath)) {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw);
      state = {
        products: Array.isArray(parsed.products) ? parsed.products : [],
        sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        meta: {
          lastProductId: Number(parsed?.meta?.lastProductId) || 0,
          lastSaleId: Number(parsed?.meta?.lastSaleId) || 0,
          bestProductsByDate:
            parsed?.meta?.bestProductsByDate && typeof parsed.meta.bestProductsByDate === 'object'
              ? parsed.meta.bestProductsByDate
              : {}
        }
      };
    }
  } catch (error) {
    console.error('Failed to load datastore, starting fresh:', error);
    state = { ...defaultState };
  }
}

function persist() {
  const tempPath = `${dbPath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempPath, dbPath);
}

function ensureBestProductMap() {
  if (!state.meta.bestProductsByDate || typeof state.meta.bestProductsByDate !== 'object') {
    state.meta.bestProductsByDate = {};
  }
}

function nextProductId() {
  state.meta.lastProductId += 1;
  return state.meta.lastProductId;
}

function nextSaleId() {
  state.meta.lastSaleId += 1;
  return state.meta.lastSaleId;
}

function getProducts() {
  return state.products.slice().sort((a, b) => a.name.localeCompare(b.name));
}

function getProductById(id) {
  return state.products.find((product) => product.id === Number(id)) || null;
}

function getProductByName(name) {
  if (!name) return null;
  const target = name.trim().toLowerCase();
  return state.products.find((product) => product.name.toLowerCase() === target) || null;
}

function createProduct(data) {
  const now = new Date().toISOString();
  const product = {
    id: nextProductId(),
    name: data.name,
    category: data.category ?? null,
    unitPrice: Number(data.unitPrice) || 0,
    stock: Number.isFinite(data.stock) ? Number(data.stock) : 0,
    note: data.note ?? null,
    createdAt: now
  };
  state.products.push(product);
  persist();
  return product;
}

function updateProductStock(id, stock) {
  const product = getProductById(id);
  if (!product) return null;
  product.stock = Number(stock);
  persist();
  return product;
}

function recordSale(entry) {
  const now = new Date().toISOString();
  const sale = {
    id: nextSaleId(),
    productId: entry.productId ?? null,
    productName: entry.productName,
    quantity: Number(entry.quantity),
    unitPrice: Number(entry.unitPrice) || 0,
    total: Number(entry.total) || 0,
    note: entry.note ?? null,
    source: entry.source ?? 'manual',
    saleDate: entry.saleDate,
    createdAt: now
  };

  state.sales.push(sale);

  if (sale.productId) {
    const product = getProductById(sale.productId);
    if (product && Number.isFinite(Number(product.stock))) {
      const remaining = Number(product.stock) - sale.quantity;
      product.stock = remaining >= 0 ? remaining : 0;
    }
  }

  persist();
  return sale;
}

function getSalesByDate(date) {
  return state.sales.filter((sale) => sale.saleDate === date);
}

function getSalesByMonth(monthKey) {
  if (!monthKey) {
    return [];
  }
  return state.sales.filter((sale) =>
    typeof sale.saleDate === 'string' && sale.saleDate.startsWith(`${monthKey}`)
  );
}

function setBestProductForDate(date, productName) {
  if (!date) {
    return;
  }
  ensureBestProductMap();
  const current = state.meta.bestProductsByDate[date] ?? null;
  if (!productName) {
    if (current) {
      delete state.meta.bestProductsByDate[date];
      persist();
    }
    return;
  }
  if (current === productName) {
    return;
  }
  state.meta.bestProductsByDate[date] = productName;
  persist();
}

function getBestProductForDate(date) {
  ensureBestProductMap();
  return state.meta.bestProductsByDate[date] ?? null;
}

function getBestProductsMap() {
  ensureBestProductMap();
  return { ...state.meta.bestProductsByDate };
}

function getRecentSales(limit = 25) {
  return state.sales
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

function init() {
  load();
}

init();

module.exports = {
  getProducts,
  getProductById,
  getProductByName,
  createProduct,
  updateProductStock,
  recordSale,
  getSalesByDate,
  getSalesByMonth,
  setBestProductForDate,
  getBestProductForDate,
  getBestProductsMap,
  getRecentSales
};
