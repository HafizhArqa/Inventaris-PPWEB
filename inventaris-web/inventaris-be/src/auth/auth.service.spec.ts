import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let jwtService: { sign: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };
    jwtService = {
      sign: vi.fn().mockReturnValue('signed-token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    it('melempar ConflictException saat email sudah terpakai', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1' });

      await expect(
        service.register({ email: 'taken@example.com', password: 'password123' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('meng-hash password dengan bcrypt asli & mengembalikan token untuk user baru', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(
        ({ data }: { data: { email: string; passwordHash: string } }) =>
          Promise.resolve({
            id: '1',
            email: data.email,
            passwordHash: data.passwordHash,
          }),
      );

      const result = await service.register({
        email: 'new@example.com',
        password: 'password123',
      });

      const createCall = prisma.user.create.mock.calls[0][0] as {
        data: { email: string; passwordHash: string };
      };
      // Password tidak disimpan apa adanya...
      expect(createCall.data.passwordHash).not.toBe('password123');
      // ...melainkan hash bcrypt yang cocok saat dibandingkan
      await expect(
        bcrypt.compare('password123', createCall.data.passwordHash),
      ).resolves.toBe(true);
      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'new@example.com' },
      });
    });
  });

  describe('login', () => {
    it('melempar UnauthorizedException saat user tidak ada', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('melempar UnauthorizedException saat password salah', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'a@example.com',
        passwordHash,
      });

      await expect(
        service.login({ email: 'a@example.com', password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('mengembalikan token saat kredensial benar', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'a@example.com',
        passwordHash,
      });

      const result = await service.login({
        email: 'a@example.com',
        password: 'correct-password',
      });

      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'a@example.com' },
      });
    });
  });
});
