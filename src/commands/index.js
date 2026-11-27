import { AzuraCastClient } from '../azuracast.js';
import { getState } from '../state.js';
import { safe } from '../security.js';
import { registerBasic } from './basic.js';
import { registerStatus } from './status.js';
import { registerControl } from './control.js';
import { registerConfig } from './config.js';
import { registerUpload } from './upload.js';

export function registerCommands(bot) {
  const api = new AzuraCastClient(() => getState().api);
  const deps = { api, safe };
  registerBasic(bot, deps);
  registerStatus(bot, deps);
  registerControl(bot, deps);
  registerConfig(bot, deps);
  registerUpload(bot, deps);
  return api;
}
