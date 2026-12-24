import { X509Certificate } from 'crypto';
import * as fs from 'fs';
import * as https from 'https';
import type { FetchFn } from './client';

const PEM_BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

/**
 * CA 인증서 파일을 PEM 목록으로 읽는다. PEM(여러 장 묶음 포함)과 DER(`.cer`)을 받는다.
 * 읽을 수 없거나 인증서가 아니면 사용자에게 그대로 보일 수 있는 문구로 오류를 던진다.
 */
export function readCaCertificates(file: string): string[] {
  let content: Buffer;
  try {
    content = fs.readFileSync(file);
  } catch (err) {
    throw new Error(`CA 인증서 파일을 읽을 수 없습니다: ${file}`, { cause: err });
  }
  try {
    const blocks: (string | Buffer)[] = content.toString('latin1').match(PEM_BLOCK) ?? [content];
    return blocks.map((block) => new X509Certificate(block).toString());
  } catch (err) {
    throw new Error(`인증서 파일이 아닙니다: ${file}`, { cause: err });
  }
}

/**
 * [caFile]의 CA가 발급한 인증서만 믿는 `fetch` 대용을 만든다. 호스트 이름과 유효 기간은 그대로 검증한다.
 *
 * VS Code 확장 호스트의 전역 `fetch`에는 서버별로 CA를 지정할 방법이 없어 `https` 모듈로 보낸다.
 * 파일은 요청마다 읽으므로 인증서를 교체해도 창을 다시 열 필요가 없다. 리디렉션은 토큰이 다른 곳으로 가지 않도록 따라가지 않는다.
 */
export function createCaFetch(caFile: string): FetchFn {
  return async (url, init) => {
    const ca = readCaCertificates(caFile);
    const body = typeof init?.body === 'string' ? Buffer.from(init.body, 'utf8') : undefined;
    const headers: Record<string, string | number> = { ...(init?.headers as Record<string, string> | undefined) };
    if (body) {
      headers['Content-Length'] = body.length;
    }

    return new Promise<Response>((resolve, reject) => {
      const request = https.request(
        url,
        { method: init?.method ?? 'GET', headers, ca, rejectUnauthorized: true },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () => {
            const status = response.statusCode ?? 0;
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({
              ok: status >= 200 && status < 300,
              status,
              text: async () => text,
              json: async () => JSON.parse(text),
            } as unknown as Response);
          });
        },
      );
      request.on('error', reject);
      request.end(body);
    });
  };
}
