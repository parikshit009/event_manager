import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { approveSignupRequest, requireAdmin, requireUserFromRequest } from '@/lib/auth';

const bodySchema = z.object({
  code: z.string().min(4).max(32).optional(),
});

interface RouteParams {
  params: {
    id: string;
  };
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const user = requireUserFromRequest(request);
    requireAdmin(user);
    const { code } = bodySchema.parse(await request.json().catch(() => ({})));
    const result = approveSignupRequest(params.id, user.id, code);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Invalid payload' }, { status: 400 });
    }
    console.error('Failed to approve request', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to approve' }, { status: 400 });
  }
}


