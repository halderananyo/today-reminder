const fs = require('fs'), crypto = require('crypto');
const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
if (!fs.existsSync('wrangler.toml')) fs.copyFileSync('wrangler.example.toml', 'wrangler.toml');
let t = fs.readFileSync('wrangler.toml', 'utf8');
if (!/VAPID_PUBLIC = ""/.test(t)) { console.log('Already set up. Your access key is in ACCESS-KEY.txt.'); process.exit(0); }
rl.question('Your email (only used as a contact address for push messages): ', email => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pj = publicKey.export({ format: 'jwk' }), vj = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(pj.x, 'base64url'), Buffer.from(pj.y, 'base64url')]).toString('base64url');
  const key = crypto.randomBytes(24).toString('base64url');
  t = t.replace('VAPID_PUBLIC = ""', 'VAPID_PUBLIC = "' + pub + '"')
       .replace('VAPID_PRIVATE = ""', 'VAPID_PRIVATE = "' + vj.d + '"')
       .replace('VAPID_SUBJECT = ""', 'VAPID_SUBJECT = "mailto:' + email.trim() + '"')
       .replace('ACCESS_KEY = ""', 'ACCESS_KEY = "' + key + '"');
  fs.writeFileSync('wrangler.toml', t); fs.writeFileSync('ACCESS-KEY.txt', key + '\n');
  console.log('\nDone. Your access key (also saved in ACCESS-KEY.txt):\n\n  ' + key + '\n');
  rl.close();
});
