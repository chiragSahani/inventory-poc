// A short list of the passwords people pick most. Not a full breach list: it stops the obvious ones.
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "qwerty", "qwerty123", "qwertyuiop",
  "123456", "1234567", "12345678", "123456789", "1234567890", "0123456789", "111111", "000000", "abc123", "abcd1234",
  "iloveyou", "welcome", "welcome1", "welcome123", "admin", "admin123", "administrator", "letmein", "monkey", "dragon",
  "football", "baseball", "master", "login", "princess", "sunshine", "shadow", "superman", "trustno1", "changeme",
  "india123", "india@123", "accretion", "accretion1", "accretion123", "inventory", "inventory1", "spareparts",
  "store123", "storekeeper", "manager123", "owner123", "11111111", "1q2w3e4r", "zaq12wsx", "asdfghjkl", "q1w2e3r4",
]);

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}
