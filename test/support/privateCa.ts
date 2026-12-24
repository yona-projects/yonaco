import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** 시험용 사설 CA와 그 CA가 발급한 서버 인증서이다. 개인 키를 저장소에 두지 않으려고 시험할 때마다 openssl로 만든다. */
export interface PrivateCa {
  dir: string;
  caFile: string;
  /** 같은 CA 인증서의 DER 형식 파일 */
  caDerFile: string;
  /** 서버와 무관한 다른 CA */
  otherCaFile: string;
  /** localhost용 서버 인증서 */
  server: { key: Buffer; cert: Buffer };
  /** 같은 CA가 발급했지만 호스트 이름이 다른 인증서 */
  wrongHost: { key: Buffer; cert: Buffer };
  /** CA 없이 스스로 서명한 localhost 인증서와 그 파일 */
  selfSigned: { key: Buffer; cert: Buffer; file: string };
  dispose(): void;
}

export function createPrivateCa(): PrivateCa {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yonaco-ca-'));
  const at = (name: string) => path.join(dir, name);
  const openssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });

  const ca = (name: string) =>
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.pem`, '-days', '2', '-subj', `/CN=${name}`);
  const issue = (name: string, san: string) => {
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.csr`, '-subj', `/CN=${name}`);
    fs.writeFileSync(at(`${name}.ext`), `subjectAltName=${san}\n`);
    openssl('x509', '-req', '-in', `${name}.csr`, '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', `${name}.pem`, '-days', '2', '-extfile', `${name}.ext`);
    return { key: fs.readFileSync(at(`${name}.key`)), cert: fs.readFileSync(at(`${name}.pem`)) };
  };

  ca('ca');
  ca('other');
  openssl('x509', '-in', 'ca.pem', '-outform', 'DER', '-out', 'ca.cer');
  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'self.key', '-out', 'self.pem', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost');
  return {
    dir,
    caFile: at('ca.pem'),
    caDerFile: at('ca.cer'),
    otherCaFile: at('other.pem'),
    server: issue('server', 'DNS:localhost'),
    wrongHost: issue('wrong', 'DNS:other.example.com'),
    selfSigned: { key: fs.readFileSync(at('self.key')), cert: fs.readFileSync(at('self.pem')), file: at('self.pem') },
    dispose: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
