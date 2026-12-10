// 架空の見本。secrets/users.env と secrets/generated.env の利用者を役割で引く部品。
export const users = [];
export function userFor(role) { const u = users.find((x) => x.role === role); if (!u) throw new Error('利用者がいない: ' + role); return u.name; }
export function credentialsFromSecrets() { return {}; }
