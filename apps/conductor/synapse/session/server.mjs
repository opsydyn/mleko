import {serve} from '../correction/server.mjs';
import {archive} from './archive.mjs';
await serve(true,true,true,true,true,archive);
