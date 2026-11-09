import path from 'node:path';
import {project} from './host-common.mjs';
import {backupDatabase} from '../server/backup.mjs';
const demo=process.argv.includes('--demo');
const destination=await backupDatabase(path.join(project,'data',demo?'host-demo.sqlite':'app.sqlite'),path.join(project,'data','backups'));
console.log(destination?'Consistent SQLite backup created: '+destination:'No database file exists yet.');
