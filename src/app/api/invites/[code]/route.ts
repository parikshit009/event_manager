import { NextRequest, NextResponse } from 'next/server';

import { requireUserFromRequest } from '@/lib/auth';
import { deleteInviteByCode, getInviteByCode, withStatus } from '@/lib/invites';

interface RouteParams {
  params: {
    code: string;
  };
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    requireUserFromRequest(request);
    const code = params.code?.toUpperCase().trim();
    if (!code) {
      return NextResponse.json({ error: 'Invite code is required' }, { status: 400 });
    }

    const invite = getInviteByCode(code);
    if (!invite) {
      return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
    }

    return NextResponse.json({ invite: withStatus(invite) });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    console.error(`Failed to load invite ${params.code}`, error);
    return NextResponse.json({ error: 'Failed to load invite' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    requireUserFromRequest(request);
    const code = params.code?.toUpperCase().trim();
    if (!code) {
      return NextResponse.json({ error: 'Invite code is required' }, { status: 400 });
    }
    const invite = deleteInviteByCode(code);
    return NextResponse.json({ invite });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    console.error(`Failed to delete invite ${params.code}`, error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete invite' },
      { status: 400 }
    );
  }
}


