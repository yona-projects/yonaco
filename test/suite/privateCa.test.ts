import * as assert from 'assert';
import * as https from 'https';
import { AddressInfo } from 'net';
import * as vscode from 'vscode';
import * as sinon from 'sinon';
import { createPrivateCa, PrivateCa } from '../support/privateCa';

const PICK = 'CA 인증서 파일 지정';

describe('사설 CA 서버', function () {
  this.timeout(30000);
  let ca: PrivateCa;
  let server: https.Server;
  let serverUrl: string;
  let requests: number;
  let sandbox: sinon.SinonSandbox;
  let info: sinon.SinonStub;
  let error: sinon.SinonStub;
  let dialog: sinon.SinonStub;

  const config = () => vscode.workspace.getConfiguration('yona');
  const reset = async () => {
    for (const key of ['servers', 'currentServer', 'caCertificates']) {
      await config().update(key, undefined, vscode.ConfigurationTarget.Global);
    }
  };

  before(() => {
    ca = createPrivateCa();
  });
  after(() => ca.dispose());

  beforeEach(async () => {
    requests = 0;
    server = https.createServer(ca.server, (_req, res) => {
      requests++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ loginId: 'admin' }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    serverUrl = `https://localhost:${(server.address() as AddressInfo).port}`;

    await reset();
    sandbox = sinon.createSandbox();
    const input = sandbox.stub(vscode.window, 'showInputBox');
    input.onCall(0).resolves(serverUrl);
    input.onCall(1).resolves('tok');
    info = sandbox.stub(vscode.window, 'showInformationMessage').resolves(undefined);
    error = sandbox.stub(vscode.window, 'showErrorMessage').resolves(undefined);
    dialog = sandbox.stub(vscode.window, 'showOpenDialog').resolves(undefined);
    await vscode.commands.executeCommand('yona.server.add');
    await vscode.commands.executeCommand('yona.auth.login');
  });

  afterEach(async () => {
    sandbox.restore();
    await reset();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('CA를 지정하지 않으면 연결하지 않고 원인과 파일 지정 버튼을 보인다', async () => {
    await vscode.commands.executeCommand('yona.connectionTest');

    assert.strictEqual(requests, 0);
    assert.ok(error.calledWithMatch(sinon.match(/인증서를 신뢰할 수 없습니다/), PICK), JSON.stringify(error.args));
  });

  it('CA 파일을 고르면 그 서버에 저장하고 다시 연결해 성공한다', async () => {
    error.onCall(0).resolves(PICK);
    dialog.resolves([vscode.Uri.file(ca.caFile)]);

    await vscode.commands.executeCommand('yona.connectionTest');

    assert.deepStrictEqual(config().get('caCertificates'), { [serverUrl]: ca.caFile });
    assert.ok(requests > 0, JSON.stringify(error.args));
    assert.ok(info.calledWithMatch(sinon.match(/연결 성공/)), JSON.stringify(info.args));
  });

  it('다른 CA 파일을 고르면 여전히 연결하지 않는다', async () => {
    error.onCall(0).resolves(PICK);
    dialog.resolves([vscode.Uri.file(ca.otherCaFile)]);

    await vscode.commands.executeCommand('yona.connectionTest');

    assert.strictEqual(requests, 0);
    assert.strictEqual(error.callCount, 2);
    assert.strictEqual(info.calledWithMatch(sinon.match(/연결 성공/)), false);
  });

  it('인증서가 아닌 파일이나 취소는 설정을 바꾸지 않는다', async () => {
    error.resolves(PICK);
    dialog.onCall(0).resolves([vscode.Uri.file(__filename)]);
    await vscode.commands.executeCommand('yona.connectionTest');
    assert.ok(error.calledWithMatch(sinon.match(/인증서 파일이 아닙니다/)), JSON.stringify(error.args));

    await vscode.commands.executeCommand('yona.connectionTest');

    assert.deepStrictEqual(config().get('caCertificates'), {});
    assert.strictEqual(requests, 0);
  });

  it('자체 서명 인증서 서버는 그 인증서 파일을 지정해 연결한다', async () => {
    server.setSecureContext(ca.selfSigned);
    error.onCall(0).resolves(PICK);
    dialog.resolves([vscode.Uri.file(ca.selfSigned.file)]);

    await vscode.commands.executeCommand('yona.connectionTest');

    assert.ok(info.calledWithMatch(sinon.match(/연결 성공/)), JSON.stringify(error.args));
  });

  it('작업 영역 설정으로는 CA를 바꿀 수 없다', () => {
    const pkg = vscode.extensions.getExtension('yonaprojects.yona-issue-tracker')?.packageJSON;
    assert.strictEqual(pkg.contributes.configuration.properties['yona.caCertificates'].scope, 'machine');
  });
});
