import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { requireUserFromRequest } from '@/lib/auth';
import { redeemEntries } from '@/lib/invites';

const redeemSchema = z.object({
  code: z.string().min(4, 'Invite code is required'),
  count: z.number().int().min(1).max(4).default(1),
});

export async function POST(request: NextRequest) {
  try {
    requireUserFromRequest(request);
    const payload = redeemSchema.parse(await request.json());
    const invite = redeemEntries(payload.code.toUpperCase().trim(), payload.count);
    return NextResponse.json({ invite });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid payload' }, { status: 400 });
    }

    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error('Failed to redeem invite', error);
    return NextResponse.json({ error: 'Failed to redeem invite' }, { status: 500 });
  }
}


