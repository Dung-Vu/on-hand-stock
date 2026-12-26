export async function mountLegacyStocktake(app) {
  const [{ default: authRoutes }, { default: stocktakeRoutes }] = await Promise.all([
    import('./routes/auth.js'),
    import('./routes/stocktake.js'),
  ]);
  app.use('/api/auth', authRoutes);
  app.use('/api/stocktake', stocktakeRoutes);
}
