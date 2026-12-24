const express = require('express');

function createNewsRouter({ fetchLiveIndianNews, corporateActions = [] }) {
  const router = express.Router();

  router.get('/news', async (req, res) => {
    const news = await fetchLiveIndianNews();
    res.json({ success: true, news, corporateActions });
  });

  router.get('/news/live', async (req, res) => {
    const news = await fetchLiveIndianNews();
    res.json({ success: true, count: news.length, data: news });
  });

  return router;
}

module.exports = createNewsRouter;
