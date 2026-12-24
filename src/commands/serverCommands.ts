import * as vscode from 'vscode';
import { ServerRegistry } from '../config/serverConfig';
import { TokenStore } from '../auth/tokenStore';
import { Prompter, promptAddServer, promptLogin, promptSwitchServer } from '../auth/loginFlow';
import { ApiError } from '../api/apiError';
import { readCaCertificates } from '../api/caFetch';
import { createScopedApiClient } from '../api/clientFactory';
import { describeNetworkError, isUntrustedIssuerError } from '../api/networkError';
import { refreshServerStatusBarItem } from '../tree/serverStatusBar';

export const vscodePrompter: Prompter = {
  async askInput({ prompt, password, validate }) {
    return vscode.window.showInputBox({
      prompt,
      password: password ?? false,
      validateInput: validate,
      ignoreFocusOut: true,
    });
  },
  async askPick(items, placeHolder) {
    return vscode.window.showQuickPick(items, { placeHolder });
  },
};

const PICK_CA_FILE = 'CA 인증서 파일 지정';

/**
 * 서버 인증서의 발급자를 믿을 수 없음을 알리고 CA 인증서 파일을 고르게 한다.
 * 올바른 인증서 파일을 골라 그 서버의 설정에 저장했으면 `true`이다.
 */
async function offerCaCertificate(serverRegistry: ServerRegistry, serverUrl: string, reason: string): Promise<boolean> {
  const picked = await vscode.window.showErrorMessage(
    `연결 실패: 서버의 인증서를 신뢰할 수 없습니다. ${reason}`,
    PICK_CA_FILE,
  );
  if (picked !== PICK_CA_FILE) {
    return false;
  }
  const files = await vscode.window.showOpenDialog({
    title: `${serverUrl} 의 CA 인증서 파일`,
    openLabel: 'CA로 지정',
    canSelectMany: false,
    filters: { '인증서': ['pem', 'crt', 'cer', 'der'], '모든 파일': ['*'] },
  });
  if (!files || files.length === 0) {
    return false;
  }
  const file = files[0].fsPath;
  try {
    readCaCertificates(file);
  } catch (err) {
    void vscode.window.showErrorMessage(err instanceof Error ? err.message : String(err));
    return false;
  }
  await serverRegistry.setCaCertificate(serverUrl, file);
  return true;
}

export function registerServerCommands(
  context: vscode.ExtensionContext,
  serverRegistry: ServerRegistry,
  tokenStore: TokenStore,
  statusBarItem: vscode.StatusBarItem,
  prompter: Prompter = vscodePrompter,
  onAuthOrServerChange?: () => void,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('yona.server.add', async () => {
      const url = await promptAddServer(prompter, serverRegistry);
      refreshServerStatusBarItem(statusBarItem, serverRegistry);
      onAuthOrServerChange?.();
      if (url) {
        void vscode.window.showInformationMessage(`Yona 서버가 등록되었습니다: ${url}`);
      }
    }),

    vscode.commands.registerCommand('yona.server.switch', async () => {
      const picked = await promptSwitchServer(prompter, serverRegistry);
      refreshServerStatusBarItem(statusBarItem, serverRegistry);
      onAuthOrServerChange?.();
      if (!picked) {
        return;
      }
      void vscode.window.showInformationMessage(`Yona 서버 전환: ${picked}`);
    }),

    vscode.commands.registerCommand('yona.auth.login', async () => {
      // 서버가 없을 때만 오류이다. 토큰 입력을 취소하거나 비운 경우는 사용자가 그만둔 것이므로 조용히 끝낸다.
      if (!serverRegistry.getCurrent()) {
        void vscode.window.showErrorMessage(
          '로그인에 실패했습니다. 먼저 "Yona: 서버 등록"으로 서버를 등록해주세요.',
        );
        return;
      }
      const ok = await promptLogin(prompter, serverRegistry, tokenStore, 'scoped');
      if (!ok) {
        return;
      }
      onAuthOrServerChange?.();
      void vscode.window.showInformationMessage('로그인 정보가 저장되었습니다.');
    }),

    vscode.commands.registerCommand('yona.connectionTest', async () => {
      const client = await createScopedApiClient(serverRegistry, tokenStore);
      if (!client) {
        void vscode.window.showErrorMessage(
          '등록된 서버/토큰이 없습니다. "Yona: 서버 등록"과 "Yona: 로그인"을 먼저 실행하세요.',
        );
        return;
      }

      try {
        await client.getJSON('/-_-api/v1/user');
        void vscode.window.showInformationMessage(`연결 성공: ${client.serverUrl}`);
      } catch (err) {
        if (isUntrustedIssuerError(err)) {
          if (await offerCaCertificate(serverRegistry, client.serverUrl, describeNetworkError(err))) {
            onAuthOrServerChange?.();
            await vscode.commands.executeCommand('yona.connectionTest');
          }
          return;
        }
        const message = err instanceof ApiError ? `${err.status}: ${err.body}` : describeNetworkError(err);
        void vscode.window.showErrorMessage(`연결 실패: ${message}`);
      }
    }),
  );
}
