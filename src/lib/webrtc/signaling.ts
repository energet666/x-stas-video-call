export type SignalType = 'offer' | 'answer';

type SignalPayload = {
  version: 1;
  type: SignalType;
  description: RTCSessionDescriptionInit;
};

const PREFIX = 'hc1.';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }

  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function transform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const source = new Blob([bytes as BlobPart]).stream();
  const transformed = source.pipeThrough(stream);
  return new Uint8Array(await new Response(transformed).arrayBuffer());
}

export async function encodeSignal(
  type: SignalType,
  description: RTCSessionDescriptionInit
): Promise<string> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Этот браузер не поддерживает упаковку кода приглашения.');
  }

  const payload: SignalPayload = { version: 1, type, description };
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await transform(json, new CompressionStream('gzip'));
  return `${PREFIX}${bytesToBase64Url(compressed)}`;
}

export async function decodeSignal(value: string, expectedType?: SignalType): Promise<SignalPayload> {
  const normalized = value.trim();
  if (!normalized.startsWith(PREFIX)) {
    throw new Error('Код имеет неизвестный формат.');
  }

  try {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Этот браузер не поддерживает распаковку кода приглашения.');
    }

    const compressed = base64UrlToBytes(normalized.slice(PREFIX.length));
    const json = await transform(compressed, new DecompressionStream('gzip'));
    const payload = JSON.parse(new TextDecoder().decode(json)) as Partial<SignalPayload>;

    if (
      payload.version !== 1 ||
      (payload.type !== 'offer' && payload.type !== 'answer') ||
      !payload.description?.sdp ||
      payload.description.type !== payload.type
    ) {
      throw new Error('Некорректная структура кода.');
    }

    if (expectedType && payload.type !== expectedType) {
      throw new Error(
        expectedType === 'offer'
          ? 'Это код ответа, а нужен код приглашения.'
          : 'Это код приглашения, а нужен код ответа.'
      );
    }

    return payload as SignalPayload;
  } catch (error) {
    if (error instanceof Error && error.message !== 'Invalid character') {
      throw error;
    }
    throw new Error('Не удалось прочитать код. Проверьте, что он скопирован полностью.');
  }
}

export function invitationUrl(code: string): string {
  const url = new URL(window.location.href);
  url.hash = `join=${encodeURIComponent(code)}`;
  return url.toString();
}
