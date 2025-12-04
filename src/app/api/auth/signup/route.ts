import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { createSignupRequest, getUserByName } from '@/lib/auth';

const signupSchema = z.object({
  name: z.string().min(3, 'Name is required'),
  email: z.string().email('Invalid email').optional(),
  message: z.string().max(500, 'Message too long').optional(),
});

export async function POST(request: NextRequest) {
  try {
    const payload = signupSchema.parse(await request.json());
    if (getUserByName(payload.name)) {
      return NextResponse.json({ error: 'An active user with this name already exists' }, { status: 409 });
    }
    const requestRecord = createSignupRequest(payload);
    return NextResponse.json({ request: requestRecord }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid data' }, { status: 400 });
    }
    console.error('Signup request failed', error);
    return NextResponse.json({ error: 'Unable to submit request' }, { status: 500 });
  }
}


