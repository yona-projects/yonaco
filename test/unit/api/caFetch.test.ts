import * as assert from 'assert';
import * as fs from 'fs';
import * as https from 'https';
import * as path from 'path';
import { AddressInfo } from 'net';
import { ApiClient } from '../../../src/api/client';
import { ApiError } from '../../../src/api/apiError';
import { createCaFetch, readCaCertificates } from '../../../src/api/caFetch';
import { createPrivateCa, PrivateCa } from '../../support/privateCa';

describe('caFetch (사설 CA 서버)', function () {
  this.timeout(30000);
  let ca: PrivateCa;
  let servers: https.Server[];
  let received: { method?: string; url?: string; auth?: string; body: string }[];

  before(() => {
    ca = createPrivateCa();
  });
  after(() => ca.dispose());
  beforeEach(() => {
    servers = [];
    received = [];
  });
  afterEach(async () => {
    await Promise.all(servers.map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
  });

  async function start(identity: { key: Buffer; cert: Buffer }): Promise<string> {
    const server = https.createServer(identity, (req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        received.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: Buffer.concat(chunks).toString('utf8') });
        if (req.url === '/moved') {
          res.writeHead(302, { Location: '/elsewhere' });
          res.end();
          return;
        }
        res.writeHead(req.url === '/missing' ? 404 : 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ name: '관리자' }));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `https://localhost:${(server.address() as AddressInfo).port}`;
  }

  it('CA를 지정하지 않으면 사설 CA 서버에 연결하지 못한다(대조)', async () => {
    const url = await start(ca.server);
    await assert.rejects(new ApiClient(url, 'tok').getJSON('/x'));
    assert.strictEqual(received.length, 0);
  });

  it('지정한 CA가 발급한 서버에 연결해 헤더와 한글 본문을 주고받는다', async () => {
    const client = new ApiClient(await start(ca.server), 'tok', createCaFetch(ca.caFile));

    assert.deepStrictEqual(await client.getJSON('/u?q=1'), { name: '관리자' });
    await client.patchJSON('/b', { title: '한글 제목' });

    assert.deepStrictEqual([received[0].method, received[0].url, received[0].auth], ['GET', '/u?q=1', 'token tok']);
    assert.strictEqual(received[1].method, 'PATCH');
    assert.deepStrictEqual(JSON.parse(received[1].body), { title: '한글 제목' });
  });

  it('DER 형식(.cer) 파일도 쓸 수 있다', async () => {
    const client = new ApiClient(await start(ca.server), 'tok', createCaFetch(ca.caDerFile));
    assert.deepStrictEqual(await client.getJSON('/u'), { name: '관리자' });
  });

  it('다른 CA를 지정하면 거부하고 토큰을 보내지 않는다', async () => {
    const client = new ApiClient(await start(ca.server), 'tok', createCaFetch(ca.otherCaFile));
    await assert.rejects(client.getJSON('/u'));
    assert.strictEqual(received.length, 0);
  });

  it('CA가 맞아도 호스트 이름이 다른 인증서는 거부한다', async () => {
    const client = new ApiClient(await start(ca.wrongHost), 'tok', createCaFetch(ca.caFile));
    await assert.rejects(client.getJSON('/u'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
    assert.strictEqual(received.length, 0);
  });

  it('2xx가 아니면 ApiError이고 리디렉션은 따라가지 않는다', async () => {
    const client = new ApiClient(await start(ca.server), 'tok', createCaFetch(ca.caFile));
    await assert.rejects(client.getJSON('/missing'), (err: unknown) => err instanceof ApiError && err.status === 404);
    await assert.rejects(client.getJSON('/moved'), (err: unknown) => err instanceof ApiError && err.status === 302);
    assert.strictEqual(received.length, 2);
  });

  it('파일이 없거나 인증서가 아니면 경로와 함께 이유를 알린다', async () => {
    const notCert = path.join(ca.dir, 'not-cert.pem');
    fs.writeFileSync(notCert, '인증서가 아님');
    await assert.rejects(createCaFetch('/없는/파일.pem')('https://localhost:1/'), /CA 인증서 파일을 읽을 수 없습니다: \/없는\/파일\.pem/);
    assert.throws(() => readCaCertificates(notCert), /인증서 파일이 아닙니다/);
  });

  it('여러 인증서를 묶은 PEM은 모두 읽는다', () => {
    const bundle = path.join(ca.dir, 'bundle.pem');
    fs.writeFileSync(bundle, Buffer.concat([fs.readFileSync(ca.otherCaFile), fs.readFileSync(ca.caFile)]));
    assert.strictEqual(readCaCertificates(bundle).length, 2);
  });
});
