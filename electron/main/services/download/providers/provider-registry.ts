import type { DownloadProvider } from './download-provider';
import { YouTubeProvider } from './youtube.provider';
import {
  AuthorizedHttpProvider,
  type AuthorizedHttpProviderOptions
} from './authorized-http.provider';

export class DownloadProviderRegistry {
  private readonly providers: DownloadProvider[];

  constructor(httpOptions?: AuthorizedHttpProviderOptions) {
    // YouTube provider is registered first so YouTube URLs are always handled
    // explicitly as online-only rather than hitting the generic HTTP provider.
    this.providers = [
      new YouTubeProvider(),
      new AuthorizedHttpProvider(httpOptions)
    ];
  }

  public resolve(url: string): DownloadProvider | null {
    for (const provider of this.providers) {
      if (provider.canHandle(url)) {
        return provider;
      }
    }
    return null;
  }

  public list(): DownloadProvider[] {
    return [...this.providers];
  }
}
