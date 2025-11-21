const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
require('./utils/db');

const salesRoutes = require('./routes/sales');
const productRoutes = require('./routes/products');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// Health check endpoint for deployment platforms
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'AccounTalk Backend is running' });
});

app.use('/sales', salesRoutes);
app.use('/products', productRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => console.log(`✅ AccounTalk Backend running on port ${PORT}`));