import * as bcrypt from 'bcrypt';

export const hashPassword = (password: string) => bcrypt.hash(password, 10);

export const compare = (password: string, hash: string) =>
  bcrypt.compare(password, hash);
