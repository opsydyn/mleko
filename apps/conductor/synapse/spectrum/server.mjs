import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';
import {Blindfold} from '../blindfold/session.mjs';

await serve(true,true,true,true,true,archive,['Spectrum',8792],Blindfold);
