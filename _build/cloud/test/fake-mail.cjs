// A pretend mail server that keeps what it gets, and a pretend "sign in at another site" (the part Google plays), for run-auth.sh
const net = require('net'), http = require('http'), fs = require('fs'), path = require('path');
module.exports = function (mailPort, sitePort, mails) {
  const box = [], state = { person: null, refuse: false };
  const smtp = net.createServer((c) => { let data = false, buf = '', msg = '', to = []; c.write('220 test\r\n'); c.on('error', () => {});
    c.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) { if (l === '.') { data = false; const body = msg.split('\r\n\r\n').slice(1).join('\n').replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
          box.push({ to: to.join(), raw: msg, subject: (msg.match(/^Subject: (.*)$/m) || [])[1] || '', body, code: (body.match(/\b(\d{6})\b/) || [])[1] }); msg = ''; to = []; c.write('250 ok\r\n'); } else msg += l + '\r\n'; continue; }
      const v = l.slice(0, 4).toUpperCase();
      if (v === 'RCPT') { if (state.refuse) { c.write('550 no\r\n'); continue; } to.push((l.match(/<(.*?)>/) || [])[1]); c.write('250 ok\r\n'); }
      else if (v === 'DATA') { data = true; c.write('354 go\r\n'); } else if (v === 'QUIT') { c.write('221 bye\r\n'); c.end(); } else c.write('250 ok\r\n'); } }); }).listen(mailPort, '127.0.0.1');
  const site = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'), json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (u.pathname.endsWith('.html')) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(fs.readFileSync(path.join(mails, path.basename(u.pathname)))); }
    if (u.pathname.endsWith('/auth')) { r.writeHead(302, { location: u.searchParams.get('redirect_uri') + '?code=c&state=' + u.searchParams.get('state') }); return r.end(); }
    if (u.pathname.endsWith('/token')) return json({ access_token: 'a', token_type: 'bearer', expires_in: 60 });
    if (u.pathname.endsWith('/userinfo')) return json(state.person); r.writeHead(404); r.end(); }).listen(sitePort, '127.0.0.1');
  return { box, state, close: () => { smtp.close(); site.close(); } };
};
