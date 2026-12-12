import ds from '../data-source';
import { User } from '../../entities/user.entity';
import { AlertRule } from '../../entities/alert-rule.entity';
import { UserRole, UserStatus } from '../../common/enums/user.enum';
import { hashPassword } from '../../utils/bcrypt';
import { DEFAULT_RULES } from '../../modules/monitoring/alerts';
import { isEmail } from 'class-validator';

async function seed() {
  await ds.initialize();

  try {
    await ds.transaction(async (tx) => {
      await tx.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');

      const repo = tx.getRepository(User);

      if (
        !(await repo.countBy({
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
        }))
      ) {
        const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
          password = process.env.ADMIN_PASSWORD || '';

        if (
          !isEmail(email) ||
          email.length > 100 ||
          password.length < 12 ||
          Buffer.byteLength(password) > 72
        )
          throw new Error(
            'Set valid ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters, max 72 UTF-8 bytes)',
          );

        if (
          (await repo.findOneBy({ email })) ||
          (await repo.findOneBy({ username: 'admin' }))
        )
          throw new Error(
            'Existing account conflicts with initial admin; manual recovery required',
          );

        await repo.insert({
          email,
          username: 'admin',
          full_name: 'Administrator',
          hash_password: await hashPassword(password),
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
        });
      }

      for (const [code, rule] of Object.entries(DEFAULT_RULES))
        await tx
          .getRepository(AlertRule)
          .createQueryBuilder()
          .insert()
          .values({ code, threshold: rule.threshold, enabled: true })
          .orIgnore()
          .execute();
    });

    console.log('Seed complete (existing data preserved)');
  } finally {
    await ds.destroy();
  }
}

seed().catch((e) => {
  console.error('Seed failed:', e.message);
  process.exitCode = 1;
});
