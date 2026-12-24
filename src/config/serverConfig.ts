import type * as vscode from 'vscode';

const SERVERS_KEY = 'servers';
const CURRENT_SERVER_KEY = 'currentServer';
const CA_CERTIFICATES_KEY = 'caCertificates';

/** 비교용으로 출처의 대소문자와 끝의 슬래시를 정리한다. https 주소가 아니면 `undefined`이다. */
function httpsKey(url: string): string | undefined {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' ? `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}` : undefined;
  } catch {
    return undefined;
  }
}

export class ServerRegistry {
  constructor(
    private readonly getConfig: () => vscode.WorkspaceConfiguration,
    private readonly target?: vscode.ConfigurationTarget,
  ) {}

  list(): string[] {
    return this.getConfig().get<string[]>(SERVERS_KEY, []);
  }

  async add(url: string): Promise<void> {
    if (this.list().includes(url)) {
      return;
    }
    await this.getConfig().update(SERVERS_KEY, [...this.list(), url], this.target);
  }

  async remove(url: string): Promise<void> {
    await this.getConfig().update(
      SERVERS_KEY,
      this.list().filter((server) => server !== url),
      this.target,
    );
  }

  getCurrent(): string | undefined {
    return this.getConfig().get<string | undefined>(CURRENT_SERVER_KEY, undefined);
  }

  /** 이 서버의 인증서를 검증할 사설 CA 인증서 파일 경로이다. 지정하지 않았으면 `undefined`이다. */
  getCaCertificate(url: string): string | undefined {
    const key = httpsKey(url);
    if (key === undefined) {
      return undefined;
    }
    return Object.entries(this.caCertificates()).find(([server]) => httpsKey(server) === key)?.[1];
  }

  async setCaCertificate(url: string, file: string): Promise<void> {
    const key = httpsKey(url);
    const others = Object.entries(this.caCertificates()).filter(([server]) => httpsKey(server) !== key);
    await this.getConfig().update(CA_CERTIFICATES_KEY, { ...Object.fromEntries(others), [url]: file }, this.target);
  }

  private caCertificates(): Record<string, string> {
    return this.getConfig().get<Record<string, string>>(CA_CERTIFICATES_KEY, {});
  }

  async setCurrent(url: string): Promise<void> {
    await this.getConfig().update(CURRENT_SERVER_KEY, url, this.target);
  }
}
