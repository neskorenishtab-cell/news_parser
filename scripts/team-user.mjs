import { randomBytes } from 'node:crypto';
import { passwordHash, roles } from '../lib/auth.ts';

const [name,role]=process.argv.slice(2);
if (!name || !/^[a-z0-9._-]{2,40}$/.test(name) || !Object.hasOwn(roles,role)) {
  console.error('npm run team:user -- login admin|editor|author');
  process.exitCode=1;
} else {
  const password=randomBytes(24).toString('base64url');
  console.log('Запис для масиву TEAM_USERS');
  console.log(JSON.stringify({name,role,hash:await passwordHash(password)}));
  console.log('Збережіть пароль у менеджері паролів');
  console.log(password);
}
