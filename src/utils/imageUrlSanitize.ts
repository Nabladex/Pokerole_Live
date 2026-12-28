const DEFAULT_MAX_AVATAR_BYTES = 16_000;

export const MAX_AVATAR_DATA_URL_BYTES = DEFAULT_MAX_AVATAR_BYTES;

const DATA_URL_PREFIX_RE = /^data:/i;

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(webp|jpeg|png|gif);base64,([A-Za-z0-9+/]+={0,2})$/i;

const utf8Encoder = new TextEncoder();

export interface SanitizeImageUrlOptions {
  allowExternalHttps?: boolean;
  maxDataUrlBytes?: number;
}

function isPrivateOrLoopbackIpv4(
  octets: [number, number, number, number],
): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 documentation (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 documentation (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 documentation (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved
  return false;
}

function parseIpv4Octets(
  host: string,
): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return octets as [number, number, number, number];
}

function parseIpv6Part(tokens: string[], allowTrailingIpv4: boolean): number[] | null {
  const hextets: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token) return null;
    const isLast = i === tokens.length - 1;
    if (allowTrailingIpv4 && isLast && token.includes('.')) {
      const octets = parseIpv4Octets(token);
      if (!octets) return null;
      hextets.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
    hextets.push(Number.parseInt(token, 16));
  }
  return hextets;
}

function parseIpv6Hextets(rawIpv6: string): number[] | null {
  const addr = rawIpv6.split('%')[0];
  if (!addr) return null;

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const hasCompression = doubleColonParts.length === 2;
  const leftRaw = doubleColonParts[0];
  const rightRaw = hasCompression ? doubleColonParts[1] : '';

  const leftTokens = leftRaw ? leftRaw.split(':') : [];
  const rightTokens = rightRaw ? rightRaw.split(':') : [];

  const leftHextets = parseIpv6Part(leftTokens, !hasCompression);
  if (!leftHextets) return null;
  const rightHextets = parseIpv6Part(rightTokens, hasCompression);
  if (!rightHextets) return null;

  if (hasCompression) {
    const missing = 8 - (leftHextets.length + rightHextets.length);
    if (missing < 1) return null;
    return [
      ...leftHextets,
      ...new Array<number>(missing).fill(0),
      ...rightHextets,
    ];
  }

  if (leftHextets.length !== 8) return null;
  return leftHextets;
}

function isPrivateOrSpecialIpv6(hextets: readonly number[]): boolean {
  const [h0, h1, h2, h3, h4, h5] = hextets;
  if (h0 === undefined) return true;

  // ::/96 IPv4-compatible (also covers ::/128 unspecified and ::1/128 loopback)
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return true;
  }
  // ::ffff:0:0/96 IPv4-mapped
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0xffff
  ) {
    return true;
  }
  // ::ffff:0:0:0/96 IPv4-translated
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0xffff &&
    h5 === 0
  ) {
    return true;
  }
  // 100::/64 discard-only
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;
  // 64:ff9b::/96 NAT64 well-known prefix
  if (
    h0 === 0x0064 &&
    h1 === 0xff9b &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0
  ) {
    return true;
  }
  // 64:ff9b:1::/48 NAT64 local-use prefix
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0x0001) return true;
  // 2001:db8::/32 documentation
  if (h0 === 0x2001 && h1 === 0x0db8) return true;
  // 2002::/16 6to4
  if (h0 === 0x2002) return true;
  // fc00::/7 unique local addresses
  if ((h0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local addresses
  if ((h0 & 0xffc0) === 0xfe80) return true;
  // ff00::/8 multicast addresses
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return true;
  }

  if (host.startsWith('[') && host.endsWith(']')) {
    const ipv6 = host.slice(1, -1);
    const hextets = parseIpv6Hextets(ipv6);
    if (!hextets) return true;
    return isPrivateOrSpecialIpv6(hextets);
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isPrivateOrLoopbackIpv4(ipv4);
  }

  return false;
}

export function estimateUtf8Bytes(text: string): number {
  if (!text) return 0;
  return utf8Encoder.encode(text).byteLength;
}

export function isDataUrl(value: unknown): value is string {
  return typeof value === 'string' && DATA_URL_PREFIX_RE.test(value.trim());
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (typeof dataUrl !== 'string') return 0;
  const trimmed = dataUrl.trim();
  if (!isDataUrl(trimmed)) return 0;
  return estimateUtf8Bytes(trimmed);
}

export function isValidExternalImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeImageUrl(
  raw: unknown,
  options?: SanitizeImageUrlOptions,
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (isDataUrl(trimmed)) {
    const match = SAFE_RASTER_DATA_URL_RE.exec(trimmed);
    if (!match?.[1] || !match[2]) return undefined;
    const canonical = `data:image/${match[1].toLowerCase()};base64,${match[2]}`;
    const maxDataUrlBytes =
      options?.maxDataUrlBytes ?? DEFAULT_MAX_AVATAR_BYTES;
    if (!Number.isFinite(maxDataUrlBytes) || maxDataUrlBytes <= 0) {
      return undefined;
    }
    if (estimateDataUrlBytes(canonical) > maxDataUrlBytes) return undefined;
    return canonical;
  }

  if (options?.allowExternalHttps === true && isValidExternalImageUrl(trimmed)) {
    return trimmed;
  }

  return undefined;
}

export function extractDataUrlContentType(dataUrl: string): string | null {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = SAFE_RASTER_DATA_URL_RE.exec(trimmed);
  if (!match?.[1]) return null;
  return `image/${match[1].toLowerCase()}`;
}
