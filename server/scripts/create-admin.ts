import bcrypt from 'bcrypt';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { runMigrations } from '../src/db/migrate.ts';
import { createPgPool } from '../src/db/pool.ts';

loadDotenv();

function readFlag(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  return args[index + 1];
}

const inputSchema = z.object({
  databaseUrl: z.string().trim().min(1, 'Thiếu DATABASE_URL'),
  username: z
    .string()
    .trim()
    .min(2, 'Tên đăng nhập tối thiểu 2 ký tự')
    .max(50, 'Tên đăng nhập tối đa 50 ký tự')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Tên đăng nhập chỉ gồm chữ, số và . _ -'),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự'),
});

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const positional = args.filter((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--'));

  const parsed = inputSchema.safeParse({
    databaseUrl: process.env.DATABASE_URL ?? '',
    username: readFlag(args, '--username') ?? positional[0] ?? process.env.ADMIN_USERNAME ?? '',
    password: readFlag(args, '--password') ?? positional[1] ?? process.env.ADMIN_PASSWORD ?? '',
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map(i => i.message).join('; ');
    console.error(`Tham số không hợp lệ: ${details}`);
    console.error(
      'Cách dùng: node scripts/create-admin.ts --username <tên> --password <mật-khẩu> (hoặc ADMIN_USERNAME, ADMIN_PASSWORD)'
    );
    process.exit(1);
  }

  const { databaseUrl, username, password } = parsed.data;
  const db = createPgPool(databaseUrl);

  try {
    await runMigrations(db);

    const existing = await db.query<{ id: number }>('SELECT id FROM users WHERE username = $1', [
      username,
    ]);
    if (existing.rows.length > 0) {
      console.log(`Tài khoản quản trị "${username}" đã tồn tại.`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await db.query(
      `INSERT INTO users (username, password_hash, role, is_active)
       VALUES ($1, $2, 'admin', true)`,
      [username, passwordHash]
    );
    console.log(`Đã tạo tài khoản quản trị "${username}".`);
  } finally {
    await db.close();
  }
}

main().catch(err => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Tạo tài khoản quản trị thất bại: ${message}`);
  process.exit(1);
});
