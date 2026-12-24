/** `fetch`는 실제 이유를 `cause`에 숨기고 "fetch failed"만 보이므로, 원인을 꺼내 사용자에게 알린다. */

/** 발급자를 믿을 수 없다는 오류이다. CA 인증서를 지정하면 풀 수 있는 것만 넣는다(만료나 호스트 이름 불일치는 아니다). */
const UNTRUSTED_ISSUER_CODES = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
]);

/** 오류와 그 원인을 바깥쪽부터 늘어놓는다. */
function chain(err: unknown): { code?: string; message: string }[] {
  const result: { code?: string; message: string }[] = [];
  let current = err;
  while (current instanceof Error && result.length < 5) {
    const code = (current as { code?: unknown }).code;
    result.push({ code: typeof code === 'string' ? code : undefined, message: current.message });
    current = (current as { cause?: unknown }).cause;
  }
  return result;
}

/** 서버 인증서의 발급자를 믿을 수 없어 난 오류이면 `true`이다. */
export function isUntrustedIssuerError(err: unknown): boolean {
  return chain(err).some(({ code }) => code !== undefined && UNTRUSTED_ISSUER_CODES.has(code));
}

/** 원인 코드(없으면 원인의 메시지)를 붙인 설명을 돌려준다. */
export function describeNetworkError(err: unknown): string {
  const [outer, cause] = chain(err);
  if (!outer) {
    return String(err);
  }
  return cause ? `${outer.message} (${cause.code ?? cause.message})` : outer.message;
}
