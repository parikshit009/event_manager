import { NextRequest, NextResponse } from 'next/server';

import { listPendingSignupRequests, requireAdmin, requireUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const user = requireUserFromRequest(request);
    requireAdmin(user);
    const requests = listPendingSignupRequests();
    return NextResponse.json({ requests });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    console.error('Failed to list signup requests', error);
    return NextResponse.json({ error: 'Unable to load requests' }, { status: 500 });
  }
}


