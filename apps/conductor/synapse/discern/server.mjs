import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';
import {Blindfold} from '../blindfold/session.mjs';

// Keep the take archive alongside this desk's own local knowledge store.
await serve(true,true,true,true,true,archive,['Discern',8791],Blindfold);
