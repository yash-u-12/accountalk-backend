const express = require('express');
const {
  getProducts,
  getProductById,
  getProductByName,
  createProduct,
  updateProductStock
} = require('../utils/db');

const router = express.Router();

router.get('/', (req, res) => {
  const products = getProducts();
  res.json({ products });
});

router.get('/:id', (req, res) => {
  const product = getProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: 'Product not found.' });
  }
  res.json({ product });
});

router.post('/', (req, res) => {
  const { name, category = '', unitPrice = 0, stock = 0, note = '' } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ message: 'Product name is required.' });
  }

  const existing = getProductByName(name.trim());
  if (existing) {
    return res.status(409).json({ message: 'A product with this name already exists.', product: existing });
  }

  const payload = {
    name: name.trim(),
    category: category ? String(category).trim() : null,
    unitPrice: Number(unitPrice) >= 0 ? Number(unitPrice) : 0,
    stock: Number.isFinite(Number(stock)) ? Number(stock) : 0,
    note: note ? String(note).trim() : null
  };

  const product = createProduct(payload);

  res.status(201).json({ message: 'Product created successfully.', product });
});

router.patch('/:id/stock', (req, res) => {
  const id = Number(req.params.id);
  const { stock } = req.body;

  if (!Number.isFinite(Number(stock))) {
    return res.status(400).json({ message: 'Stock must be a number.' });
  }

  const existing = getProductById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Product not found.' });
  }

  const updated = updateProductStock(id, Number(stock));

  res.json({ message: 'Stock updated.', product: updated });
});

module.exports = router;
