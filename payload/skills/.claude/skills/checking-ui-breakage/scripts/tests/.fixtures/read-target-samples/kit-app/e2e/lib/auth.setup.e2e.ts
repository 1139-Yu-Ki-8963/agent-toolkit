import { users } from './users.mjs';
for (const { name } of users) test.setup(name + ' でログインする', { sessions: [name] }, async ({ session, credentials }) => { await credentials.user(name); await session.save(name); });
