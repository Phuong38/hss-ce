import express from 'express';

const app = express();

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/users', (req, res) => {
  res.status(201).json({});
});

export default app;
