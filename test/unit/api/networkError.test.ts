import * as assert from 'assert';
import { describeNetworkError, isUntrustedIssuerError } from '../../../src/api/networkError';

function fetchFailed(code: string): Error {
  return Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('원인'), { code }) });
}

describe('networkError', () => {
  for (const code of ['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY']) {
    it(`${code}는 발급자를 믿을 수 없는 오류이다`, () => {
      assert.strictEqual(isUntrustedIssuerError(fetchFailed(code)), true);
      assert.strictEqual(isUntrustedIssuerError(Object.assign(new Error('x'), { code })), true);
    });
  }

  it('CA 파일로 풀 수 없는 오류(만료, 호스트 이름, 연결 거부)는 해당하지 않는다', () => {
    for (const code of ['CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ECONNREFUSED', 'ENOTFOUND']) {
      assert.strictEqual(isUntrustedIssuerError(fetchFailed(code)), false, code);
    }
    assert.strictEqual(isUntrustedIssuerError(undefined), false);
  });

  it('원인 코드를 붙여 "fetch failed"만 보이지 않게 한다', () => {
    assert.strictEqual(describeNetworkError(fetchFailed('ECONNREFUSED')), 'fetch failed (ECONNREFUSED)');
    assert.strictEqual(describeNetworkError(new Error('boom')), 'boom');
    assert.strictEqual(describeNetworkError('이상한 값'), '이상한 값');
  });
});
