import express from 'express';
import cors from 'cors';
import router from './routes.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Routes
app.use('/api', router);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'CK-Planner API' });
});

app.listen(PORT, () => {
  console.log(`[CK-Planner API] running on http://localhost:${PORT}`);
});
