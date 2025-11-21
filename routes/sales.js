const express = require('express');
const { parseSales } = require('../utils/parser');
const {
  getProductById,
  getProductByName,
  recordSale,
  getSalesByDate,
  getSalesByMonth,
  getProducts,
  getRecentSales,
  setBestProductForDate,
  getBestProductForDate,
  getBestProductsMap,
} = require('../utils/db');

const router = express.Router();

function normaliseDate(input) {
  if (!input) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().split('T')[0];
}

function normaliseMonth(input) {
  if (!input) return null;
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(input)) {
    return input;
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

router.post('/manual', (req, res) => {
  const { productId, quantity, note = '', saleDate } = req.body;

  const qty = Number(quantity);
  const id = Number(productId);
  const date = normaliseDate(saleDate) ?? new Date().toISOString().split('T')[0];

  if (!Number.isInteger(id)) {
    return res.status(400).json({ message: 'A valid productId is required.' });
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    return res.status(400).json({ message: 'Quantity must be a positive number.' });
  }

  const product = getProductById(id);

  if (!product) {
    return res.status(404).json({ message: 'Product not found.' });
  }

  const unitPrice = Number(product.unitPrice) || 0;
  const total = Number((unitPrice * qty).toFixed(2));

  const sale = recordSale({
    productId: product.id,
    productName: product.name,
    quantity: qty,
    unitPrice,
    total,
    note: note ? String(note).trim() : null,
    source: 'manual',
    saleDate: date,
  });

  res.status(201).json({ message: 'Sale logged successfully.', sale });
});

router.post('/upload', (req, res) => {
  const { text, date } = req.body;
  if (!text || !date) {
    return res.status(400).json({ message: 'Both text and date are required.' });
  }

  const saleDate = normaliseDate(date);
  if (!saleDate) {
    return res.status(400).json({ message: 'Date must be a valid ISO string (YYYY-MM-DD).' });
  }

  const matches = parseSales(text);
  const recordedSales = [];

  matches.forEach((match) => {
    const product = getProductByName(match.item);
    const unitPrice = product ? Number(product.unitPrice) || 0 : 0;
    const total = Number((unitPrice * match.quantity).toFixed(2));

    const saleRecord = recordSale({
      productId: product ? product.id : null,
      productName: product ? product.name : match.item,
      quantity: match.quantity,
      unitPrice,
      total,
      note: text,
      source: 'voice',
      saleDate,
    });

    recordedSales.push(saleRecord);
  });

  const responseMessage = matches.length
    ? 'Data saved successfully.'
    : 'No sale-like phrases detected, nothing was recorded.';

  res.json({ message: responseMessage, matches, sales: recordedSales });
});

router.get('/recent', (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 100) : 25;
  const rows = getRecentSales(limit);
  res.json({ sales: rows });
});

router.get('/summary/:date', (req, res) => {
  const saleDate = normaliseDate(req.params.date);

  if (!saleDate) {
    return res.status(400).json({ message: 'Date must be provided as YYYY-MM-DD.' });
  }

  const salesForDay = getSalesByDate(saleDate);
  const summaryMap = new Map();

  salesForDay.forEach((sale) => {
    const key = sale.productName;
    const entry = summaryMap.get(key) || { productName: key, quantity: 0, total: 0 };
    entry.quantity += Number(sale.quantity) || 0;
    entry.total += Number(sale.total) || 0;
    summaryMap.set(key, entry);
  });

  const grouped = Array.from(summaryMap.values()).sort((a, b) => b.quantity - a.quantity);

  const normalised = grouped.map((row) => ({
    productName: row.productName,
    quantity: Number(row.quantity),
    total: Number(row.total.toFixed(2)),
  }));

  const totalItems = normalised.reduce((sum, row) => sum + row.quantity, 0);
  const totalRevenue = normalised.reduce((sum, row) => sum + row.total, 0);
  const bestSeller = normalised.length ? normalised[0].productName : null;

  const message = totalItems
    ? `You sold ${totalItems} items on ${saleDate}. ${bestSeller ? `${bestSeller} sold most.` : ''}`.trim()
    : 'No sales recorded on this date.';

  if (bestSeller) {
    setBestProductForDate(saleDate, bestSeller);
  } else {
    setBestProductForDate(saleDate, null);
  }

  const storedBestProduct = getBestProductForDate(saleDate);

  res.json({
    date: saleDate,
    totalItems,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    bestSeller,
    bestProductOfDay: storedBestProduct,
    salesByProduct: normalised,
    message,
  });
});

router.get('/monthly/:month', (req, res) => {
  const monthKey = normaliseMonth(req.params.month);

  if (!monthKey) {
    return res.status(400).json({ message: 'Month must be provided as YYYY-MM.' });
  }

  const salesForMonth = getSalesByMonth(monthKey);
  const summaryMap = new Map();
  const dailyTotalsMap = new Map();

  salesForMonth.forEach((sale) => {
    const key = sale.productName || 'Unknown';
    const entry = summaryMap.get(key) || {
      productName: key,
      productId: sale.productId ?? null,
      quantity: 0,
      total: 0,
    };
    entry.quantity += Number(sale.quantity) || 0;
    entry.total += Number(sale.total) || 0;
    if (entry.productId == null && sale.productId != null) {
      entry.productId = sale.productId;
    }
    summaryMap.set(key, entry);

    if (typeof sale.saleDate === 'string') {
      const existing = dailyTotalsMap.get(sale.saleDate) || 0;
      dailyTotalsMap.set(sale.saleDate, existing + (Number(sale.total) || 0));
    }
  });

  const grouped = Array.from(summaryMap.values()).sort((a, b) => b.quantity - a.quantity);
  const normalised = grouped.map((row) => ({
    productId: row.productId ?? null,
    productName: row.productName,
    quantity: Number(row.quantity),
    total: Number(row.total.toFixed(2)),
  }));

  const totalItems = normalised.reduce((sum, row) => sum + row.quantity, 0);
  const totalRevenue = normalised.reduce((sum, row) => sum + row.total, 0);
  const topProduct = normalised.length ? normalised[0].productName : null;

  const productMap = new Map(getProducts().map((product) => [product.id, product]));

  const recommendations = normalised
    .filter((row) => row.productId != null)
    .map((row) => {
      const product = productMap.get(row.productId) || null;
      const stockRemaining = product != null && Number.isFinite(Number(product.stock))
        ? Number(product.stock)
        : null;
      const rawPriority = stockRemaining != null ? row.quantity - stockRemaining : row.quantity;
      const priorityScore = Number(rawPriority.toFixed(2));
      const needsRestock = stockRemaining == null ? true : rawPriority > 0;
      return {
        productId: row.productId,
        productName: row.productName,
        sold: row.quantity,
        revenue: row.total,
        stockRemaining,
        priorityScore,
        needsRestock,
      };
    })
    .sort((a, b) => {
      if (a.needsRestock !== b.needsRestock) {
        return a.needsRestock ? -1 : 1;
      }
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return b.sold - a.sold;
    });

  // Highlight items that need attention first, otherwise keep top performers.
  const restockList = (() => {
    const critical = recommendations.filter((item) => item.needsRestock);
    if (critical.length) {
      return critical.slice(0, 5);
    }
    return recommendations.slice(0, 3);
  })();

  const [yearStr, monthStr] = monthKey.split('-');
  const yearNum = Number(yearStr);
  const monthNum = Number(monthStr);
  const safeDaysInMonth = Number.isInteger(yearNum) && Number.isInteger(monthNum)
    ? new Date(yearNum, monthNum, 0).getDate()
    : 31;
  const bestProductsStore = getBestProductsMap();
  const bestProducts = Array.from({ length: safeDaysInMonth }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    const dateKey = `${monthKey}-${day}`;
    return {
      date: dateKey,
      productName: bestProductsStore[dateKey] ?? null,
    };
  });

  const dailyRevenueSeries = Array.from({ length: safeDaysInMonth }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    const dateKey = `${monthKey}-${day}`;
    const rawTotal = dailyTotalsMap.has(dateKey) ? dailyTotalsMap.get(dateKey) : 0;
    const rounded = Number((Number(rawTotal) || 0).toFixed(2));
    return {
      date: dateKey,
      total: rounded,
    };
  });

  const nextMonthFocus = normalised.slice(0, 3).map((row) => ({
    productId: row.productId,
    productName: row.productName,
    sold: row.quantity,
    revenue: row.total,
  }));

  const monthDate = new Date(`${monthKey}-01T00:00:00Z`);
  const monthLabel = Number.isNaN(monthDate.getTime())
    ? monthKey
    : monthDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  let message;
  if (!totalItems) {
    message = `No sales recorded for ${monthLabel}.`;
  } else {
    const revenueText = `Rs ${totalRevenue.toFixed(2)}`;
    const leaderText = topProduct ? `${topProduct} led the month.` : '';
    const restockText = restockList.length
      ? ` Prioritise reordering ${restockList.map((item) => item.productName).join(', ')}.`
      : '';
    message = `Across ${monthLabel}, you sold ${totalItems} items totalling ${revenueText}. ${leaderText}${restockText}`.trim();
  }

  res.json({
    month: monthKey,
    monthLabel,
    totalItems,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    topProduct,
    salesByProduct: normalised,
    recommendations: restockList,
    bestProductsByDay: bestProducts,
    nextMonthFocus,
    dailyRevenueSeries,
    message,
  });
});

module.exports = router;
