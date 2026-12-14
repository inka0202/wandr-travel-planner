import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

// Hashing cost, not a plan limit. Never lowered for tests.
export const SALT_ROUNDS = 12;

// Compared when there is no real hash (unknown email, account being deleted), so those
// answers take as long as a wrong password. Built once, with the same cost as real hashes.
const dummyHash = bcrypt.hash(crypto.randomBytes(32).toString('hex'), SALT_ROUNDS);

export const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

/**
 * @param {string} password
 * @param {string | null} hash  null: no account to check against; always false, same time
 * @returns {Promise<boolean>}
 */
export const checkPassword = async (password, hash) => {
  const matches = await bcrypt.compare(password, hash ?? (await dummyHash));
  return Boolean(hash) && matches;
};
