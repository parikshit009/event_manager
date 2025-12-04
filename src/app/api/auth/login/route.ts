import { NextRequest, NextResponse } from 'next/server';

import { createSession, verifyAccessCode } from '@/lib/auth';

const isProd = process.env.NODE_ENV === 'production';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const name = String(body.name ?? '').trim();
    const code = String(body.code ?? '').trim();

    if (!name || !code) {
      return NextResponse.json({ error: 'Name and access code are required' }, { status: 400 });
    }

    let user;
    try {
      user = verifyAccessCode(name, code);
    } catch (error) {
      if (error instanceof Error) {
        return NextResponse.json({ error: error.message }, { status: 403 });
      }
      throw error;
    }
    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const session = createSession(user.id);
    const response = NextResponse.json({
      user: { id: user.id, name: user.name, role: user.role },
    });

    response.cookies.set('session_token', session.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      expires: new Date(session.expiresAt),
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Login error', error);
    return NextResponse.json({ error: 'Unable to sign in' }, { status: 500 });
  }
}


