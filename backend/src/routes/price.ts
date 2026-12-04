import { Router } from 'express';
import { getLatestGoldPrice, calibrateGoldPrice } from '../services/goldPrice';
import { getLatestEthPrice } from '../services/ethPrice';

const router = Router();

router.get('/gold', async (_req, res) => {
  const price = await getLatestGoldPrice();
  if (!price) {
    return res.status(503).json({ error: 'Price feed warming up' });
  }
  res.json(price);
});

// POST /api/price/gold/calibrate { price } — match the tile to the broker's price.
router.post('/gold/calibrate', async (req, res) => {
  const price = Number(req.body?.price);
  if (!Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ error: 'price must be a positive number' });
  }
  const offset = await calibrateGoldPrice(price);
  if (offset == null) {
    return res.status(503).json({ error: 'Price feed warming up' });
  }
  res.json(await getLatestGoldPrice());
});

router.get('/eth', async (_req, res) => {
  const price = await getLatestEthPrice();
  if (!price) {
    return res.status(503).json({ error: 'Price feed warming up' });
  }
  res.json(price);
});

export default router;