import * as assert from 'assert';
import { ServerRegistry } from '../../../src/config/serverConfig';

class FakeWorkspaceConfiguration {
  private readonly data = new Map<string, unknown>();

  get<T>(key: string, defaultValue?: T): T {
    return (this.data.has(key) ? this.data.get(key) : defaultValue) as T;
  }

  async update(key: string, value: unknown): Promise<void> {
    this.data.set(key, value);
  }
}

describe('ServerRegistry', () => {
  it('add(url) 후 list()에 포함된다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);

    await registry.add('https://yona.example.com');

    assert.deepStrictEqual(registry.list(), ['https://yona.example.com']);
  });

  it('remove(url) 후 목록에서 사라진다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);
    await registry.add('https://a.example.com');
    await registry.add('https://b.example.com');

    await registry.remove('https://a.example.com');

    assert.deepStrictEqual(registry.list(), ['https://b.example.com']);
  });

  it('같은 url을 두 번 add해도 중복 저장되지 않는다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);

    await registry.add('https://yona.example.com');
    await registry.add('https://yona.example.com');

    assert.deepStrictEqual(registry.list(), ['https://yona.example.com']);
  });

  it('setCurrent 후 getCurrent가 같은 값을 반환한다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);

    await registry.setCurrent('https://yona.example.com');

    assert.strictEqual(registry.getCurrent(), 'https://yona.example.com');
  });

  it('등록된 서버가 없으면 list()는 빈 배열을 반환한다', () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);

    assert.deepStrictEqual(registry.list(), []);
  });

  it('CA 인증서 파일은 서버마다 따로 지정하고 다시 지정하면 바뀐다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);
    assert.strictEqual(registry.getCaCertificate('https://a.example.com'), undefined);

    await registry.setCaCertificate('https://a.example.com', '/ca/old.pem');
    await registry.setCaCertificate('https://a.example.com', '/ca/a.pem');
    await registry.setCaCertificate('https://b.example.com', '/ca/b.pem');

    assert.deepStrictEqual(config.get('caCertificates'), { 'https://a.example.com': '/ca/a.pem', 'https://b.example.com': '/ca/b.pem' });
    assert.strictEqual(registry.getCaCertificate('https://a.example.com'), '/ca/a.pem');
    assert.strictEqual(registry.getCaCertificate('https://a.example.com.evil.com'), undefined);
  });

  it('설정에 직접 적은 주소는 끝의 슬래시와 대소문자 차이를 무시하고 http 주소는 해당하지 않는다', async () => {
    const config = new FakeWorkspaceConfiguration();
    const registry = new ServerRegistry(() => config as never);
    await config.update('caCertificates', { 'https://Yona.Example.com/': '/ca.pem', 'http://plain.example.com': '/ca.pem' });

    assert.strictEqual(registry.getCaCertificate('https://yona.example.com'), '/ca.pem');
    assert.strictEqual(registry.getCaCertificate('http://plain.example.com'), undefined);
  });
});
