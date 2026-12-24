import { ServerRegistry } from '../config/serverConfig';
import { TokenStore } from '../auth/tokenStore';
import { createCaFetch } from './caFetch';
import { ApiClient } from './client';

export async function createScopedApiClient(
  serverRegistry: ServerRegistry,
  tokenStore: TokenStore,
): Promise<ApiClient | undefined> {
  const serverUrl = serverRegistry.getCurrent();
  if (!serverUrl) {
    return undefined;
  }

  const token = await tokenStore.getToken(serverUrl, 'scoped');
  if (!token) {
    return undefined;
  }

  const caFile = serverRegistry.getCaCertificate(serverUrl);
  return caFile ? new ApiClient(serverUrl, token, createCaFetch(caFile)) : new ApiClient(serverUrl, token);
}
