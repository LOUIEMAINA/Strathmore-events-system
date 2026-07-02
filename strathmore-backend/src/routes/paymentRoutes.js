import express from 'express';
import { simulateStkPush } from '../controllers/paymentController.js';
import protect from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/stk-simulate', protect, simulateStkPush);

export default router;
