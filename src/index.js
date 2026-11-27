import { Bot } from 'grammy';
import { config, validateConfig } from './config.js';
import { getState, initState, redact, saveState } from './state.js';
import { AzuraCastClient } from './azuracast.js';
import { registerCommands } from './commands/index.js';

async function main() {
  const errors = validateConfig();
  if (errors.length) {
    for (const error of errors) console.error(`[config] ${error}`);
    console.error('Impostare le variabili d’ambiente (vedi .env.example) e riavviare.');
    process.exit(1);
  }

  await initState();
  console.log(`[bot] stato: ${config.dataDir}`);

  // Se non c'e' una stazione configurata, uso la prima disponibile.
  if (!getState().api.station) {
    const probe = new AzuraCastClient(() => getState().api);
    const stations = await probe.stations().catch(() => null);
    if (Array.isArray(stations) && stations.length) {
      getState().api.station = String(stations[0].id);
      await saveState();
      console.log(`[bot] stazione rilevata: ${stations[0].name} (${stations[0].id})`);
    }
  }

  const bot = new Bot(config.botToken);
  bot.catch((err) => {
    console.error(`[bot] errore non gestito: ${redact(err.error?.message || String(err.error))}`);
  });
  registerCommands(bot);

  const stop = () => {
    void bot.stop().catch(() => {});
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  await bot.start({
    allowed_updates: ['message', 'callback_query'],
    onStart: (info) => console.log(`[bot] avviato come @${info.username}`),
  });
}

main().catch((err) => {
  console.error(`[fatal] ${redact(err?.message || String(err))}`);
  process.exit(1);
});
