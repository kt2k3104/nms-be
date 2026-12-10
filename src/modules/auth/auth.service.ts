import {
  Injectable,
  OnApplicationBootstrap,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRepository } from '../../repositories/user.repository';
import { UserRole, UserStatus } from '../../common/enums/user.enum';
import { compare, hashPassword } from '../../utils/bcrypt';
import { LoginReq } from './dto/login.req';

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  constructor(
    private readonly users: UserRepository,
    private readonly jwt: JwtService,
  ) {}

  async onApplicationBootstrap() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password || password.length < 12)
      throw new Error(
        'Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters)',
      );

    if (!(await this.users.findByEmail(email)))
      await this.users.save({
        email,
        username: 'admin',
        full_name: 'Administrator',
        hash_password: await hashPassword(password),
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      });
  }

  async login({ email, password }: LoginReq) {
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.hash_password')
      .where('u.email = :email', { email })
      .getOne();

    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      !(await compare(password, user.hash_password))
    )
      throw new UnauthorizedException('Invalid credentials');

    return {
      success: true,
      message: 'Login successfully',
      data: {
        access_token: await this.jwt.signAsync({
          sub: user.id,
          type: 'access',
        }),
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          full_name: user.full_name,
        },
      },
    };
  }
}
