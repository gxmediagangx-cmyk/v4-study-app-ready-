import { NextRequest, NextResponse } from 'next/server';
import { buildCodexOpenApiSpec, sanitizeBaseUrl } from '@/lib/codex-server';

export const runtime = 'nodejs';

function resolveRequestOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const fwdProto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  if (fwdHost && !/[\s\\]/.test(fwdHost)) {
    const proto = fwdProto === 'https' ? 'https' : 'http';
    return sanitizeBaseUrl(`${proto}://${fwdHost}`);
  }
  return sanitizeBaseUrl(req.nextUrl.origin);
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req);
  const spec = buildCodexOpenApiSpec(origin);

  return NextResponse.json(spec, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
      'X-Ruvo-Access': 'read-only',
    },
  });
}
