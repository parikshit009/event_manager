import { NextResponse } from 'next/server';
import QRCode from 'qrcode';

import { getInviteByCode } from '@/lib/invites';

interface RouteParams {
  params: {
    code: string;
  };
}

export async function GET(_: Request, { params }: RouteParams) {
  try {
    const code = params.code?.toUpperCase().trim();
    if (!code) {
      return NextResponse.json({ error: 'Invite code is required' }, { status: 400 });
    }

    const invite = getInviteByCode(code);
    if (!invite) {
      return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
    }

    const payload = JSON.stringify({
      code: invite.code,
      entries: invite.maxEntries,
    });

    const buffer = await QRCode.toBuffer(payload, {
      width: 512,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffffff',
      },
    });

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (error) {
    console.error(`Failed to render QR for ${params.code}`, error);
    return NextResponse.json({ error: 'Failed to generate QR' }, { status: 500 });
  }
}


