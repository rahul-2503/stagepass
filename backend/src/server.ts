import { loadConfig } from './config/env';
import { buildContainer } from './container';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const { app } = await buildContainer(config);

  app.listen(config.port, () => {
    console.log(`StagePass API listening on http://localhost:${config.port}`);
  });
}

bootstrap().catch((error) => {
  console.error('Failed to start StagePass API:', error);
  process.exit(1);
});
