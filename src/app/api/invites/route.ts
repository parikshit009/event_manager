import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { requireUserFromRequest } from '@/lib/auth';
import { createInvite, listInvites } from '@/lib/invites';

export async function GET(request: NextRequest) {
  try {
    requireUserFromRequest(request);
    const invites = listInvites();
    return NextResponse.json({ invites });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    console.error('Failed to fetch invites', error);
    return NextResponse.json({ error: 'Failed to load invites' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    requireUserFromRequest(request);
    const body = await request.json();
    const invite = createInvite(body);
    return NextResponse.json({ invite }, { status: 201 });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid data' }, { status: 400 });
    }
    console.error('Failed to create invite', error);
    const message = error instanceof Error ? error.message : 'Failed to create invite';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

