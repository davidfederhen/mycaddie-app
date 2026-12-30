// The privacy list in the app (K_PRIV) and the one the server enforces must be equal. Usage: node privacy-list.cjs <built app>
const fs = require('fs'), path = require('path'), js = fs.readFileSync(path.join(process.argv[2], 'screens.js'), 'utf8'), dir = path.join(__dirname, '..'), sql = fs.readdirSync(dir).filter((f) => /^\d.*\.sql$/.test(f)).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const server = [...sql.matchAll(/^ {2}\('(\w+)', +'(\w+)', +'\{([\w,]*)\}'\)[,;]/gm)].map((m) => [m[1], m[2], m[3]].join(' '));
const src = js.includes('\\nconst K_PRIV = [') ? JSON.parse('"' + js.replace(/\r?\n/g, '').match(/const K_PRIV = \[\\n(.*?)\\n\];/)[1].replace(/(?<!\\)"/g, '\\"') + '"') : (js.match(/const K_PRIV = \[\n([\s\S]*?)\n\];/) || [])[1];
if (!src || !server.length) { console.log('FAIL  list not found'); process.exit(1); }
const app = [...src.matchAll(/^ *\['(\w+)', '[^']*', '(\w+)', \[([^\]]*)\]\]/gm)].map((m) => [m[1], m[2], m[3].replace(/[' ]/g, '')].join(' '));
const off = [...app.filter((x) => !server.includes(x)).map((x) => 'only in the app: ' + x), ...server.filter((x) => !app.includes(x)).map((x) => 'only on the server: ' + x)];
console.log(off.length ? 'FAIL  ' + off.join('\n      ') : 'ok    ' + app.length + ' lines, equal'); process.exit(off.length ? 1 : 0);
