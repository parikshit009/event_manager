import { NextRequest, NextResponse } from 'next/server';

import { destroySession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get('session_token')?.value;
    if (token) {
      destroySession(token);
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set('session_token', '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      expires: new Date(0),
      path: '/',
    });
    return response;
  } catch (error) {
    console.error('Logout error', error);
    return NextResponse.json({ error: 'Unable to logout' }, { status: 500 });
  }
}


