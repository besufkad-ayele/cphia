// Run from an interactive terminal. The API key never enters shell history.
import { randomBytes } from 'node:crypto';
import { readFile, rename, writeFile, unlink, lstat } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const file = fileURLToPath(new URL('../.env.local', import.meta.url));
const senderPattern = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function validSender(value) {
  return (
    senderPattern.test(value) &&
    !/@(yourdomain\.com|your-verified-domain\.com|example\.(com|org|net))$/i.test(value)
  );
}

export function configure(source, address, key) {
  if (!validSender(address) || !/^re_[a-zA-Z0-9_-]{12,}$/.test(key))
    throw Error('Check the sender address and Resend API key format.');
  const env = parseEnv(source);
  const values = {
    RESEND_API_KEY: key,
    EMAIL_FROM: 'CPHIA Volunteers <' + address + '>',
  };
  for (const [name, value] of Object.entries(values)) {
    const entry = name + '=' + JSON.stringify(value);
    const pattern = new RegExp('^[ \\t]*(?:export[ \\t]+)?' + name + '[ \\t]*=.*$', 'gm');
    source = pattern.test(source)
      ? source.replace(pattern, () => entry)
      : source.trimEnd() + '\n' + entry + '\n';
  }
  const parsed = parseEnv(source);
  for (const [name, value] of Object.entries({ ...env, ...values }))
    if (parsed[name] !== value) throw Error('The environment file needs manual review. No changes saved.');
  return source;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--check')) throw Error('Use --check or no options.');
  if (!(await lstat(file)).isFile()) throw Error('Expected a local environment file.');
  const source = await readFile(file, 'utf8');
  const env = parseEnv(source);
  if (args.includes('--check')) {
    const address = env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_FROM ?? '';
    console.log('Resend key present:', Boolean(env.RESEND_API_KEY?.trim()));
    console.log('Sender format valid:', validSender(address));
    console.log('Local checks only. No emails sent.');
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Use a private interactive terminal.');
  let hidden = false;
  const output = new Writable({
    write(chunk, _, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  try {
    const address = (await rl.question('Resend sender email (address only) > ')).trim();
    process.stdout.write('Resend sending key (hidden) > ');
    hidden = true;
    const key = (await rl.question('')).trim();
    hidden = false;
    console.log();
    const updated = configure(source, address, key);
    if ((await readFile(file, 'utf8')) !== source) throw Error('Configuration changed. Run setup again.');
    const tmp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    try {
      await writeFile(tmp, updated, { mode: 0o600, flag: 'wx' });
      await rename(tmp, file);
    } finally {
      await unlink(tmp).catch(() => {});
    }
    console.log('Saved local Resend settings. No email was sent.');
  } finally {
    rl.close();
  }
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
