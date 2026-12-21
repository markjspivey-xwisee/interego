import type {Express} from 'express';
import {prepareFoxxiOwnerStartup} from './owner-startup.mts';

/** The stage process supplies established private ingress and native ports from trusted startup.
 * No flag alone may mount the route. Never use the synthetic fixture as a deployment entrypoint. */
export function attachPrivateOwnerCitation(app:Express, config:Parameters<typeof prepareFoxxiOwnerStartup>[0] | undefined) {
  const startup=config && prepareFoxxiOwnerStartup(config);
  const path='/api/foxxi/citations/v1/:source/:revision/:section/:passage';
  if (!startup) {
    app.all(path, (_req,res)=>{res.set('Cache-Control','private, no-store').status(404).json({status:'not-available'});});
    return null;
  }
  app.get(path,startup.viewerRead);
  return startup.privateOwnerCommand;
}
