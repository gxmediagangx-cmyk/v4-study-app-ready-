import { NextRequest, NextResponse } from 'next/server';
import { renderCodexMcpScript, sanitizeBaseUrl } from '@/lib/codex-server';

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
  const script = renderCodexMcpScript(origin);

  return new NextResponse(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ruvo-codex-mcp.mjs"',
      'Cache-Control': 'no-store',
      'X-Ruvo-Access': 'read-only',
    },
  });
}
